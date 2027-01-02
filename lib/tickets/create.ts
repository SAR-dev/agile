import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import type { TemplateSubtask } from "@/db/schema/projects";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { ticketChecklistItems as CI, tickets as I, ticketLabels as IL, ticketWatchers as IW } from "@/db/schema/tickets";
import { fireTicketCreated } from "@/lib/automations/triggers";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { notifyTicketMentions } from "@/lib/mentions";
import type { Ctx } from "@/lib/permissions/can";
import { validateCustomValues, writeCustomValues } from "@/lib/projects/fields";
import { rankBetween } from "@/lib/rank";
import { recordSprintJoin } from "@/lib/sprints/history";
import { formatTicketKey } from "@/lib/utils";
import { startingStatus } from "@/lib/workspaces/project-statuses";
import { defaultStatus, ensureDefaultStatuses, resolveStatus } from "@/lib/workspaces/statuses";
import { defaultType, ensureDefaultTypes, resolveType } from "@/lib/workspaces/ticket-types";
import { isEmptyDescription } from "./description";
import { lockProjectHierarchy } from "./locks";
import { projectByKey } from "./lookup";
import { getByKey, writeEvent } from "./read-model";
import type { CreateTicketInput } from "./schemas";
import { type LoadedTemplate, loadTemplateForCreate } from "./templates";
import type { TicketDetail, Tx, WatchReason } from "./types";
import { assigneeStatus, descriptionValues, validateLabels, validateParent, validateRefs } from "./validate";

/** An ticket row that is inserted but not yet fully "created": see {@link createWithin}. */
export type StagedTicket = { id: string; key: string; projectKey: string; templateSubtasks: TemplateSubtask[] };

export async function create(ctx: Ctx, workspaceId: string, input: Omit<CreateTicketInput, "workspaceId">): Promise<TicketDetail> {
  return finishCreate(ctx, workspaceId, await stageCreate(ctx, workspaceId, input));
}

/**
 * Insert an ticket inside a transaction the caller already owns, so the ticket
 * commits or rolls back together with the caller's own writes (for example
 * stamping the record it was created from). Everything that must see the
 * committed row — template subtasks, the read-back, automations — is deferred:
 * the caller runs {@link finishCreate} with the returned value after its
 * transaction has committed.
 */
export async function createWithin(
  tx: Tx,
  ctx: Ctx,
  workspaceId: string,
  input: Omit<CreateTicketInput, "workspaceId">,
  /** Provenance merged into the `created` activity event (for example `{ createdFromMeeting }`); never user input. */
  eventExtra: Record<string, string> = {},
): Promise<StagedTicket> {
  return stageCreate(ctx, workspaceId, input, tx, eventExtra);
}

async function stageCreate(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<CreateTicketInput, "workspaceId">,
  outer?: Tx,
  eventExtra: Record<string, string> = {},
): Promise<StagedTicket> {
  const project = await projectByKey(ctx, workspaceId, input.projectKey, "ticket:create");
  if (input.startDate && input.dueDate && input.startDate > input.dueDate) {
    throw new ValidationError("Start date must be on or before the due date", { startDate: "start_after_due" });
  }
  // Ticket templates (B3): the template fills type/description/checklist/custom
  // values underneath anything the caller supplied explicitly (per-key for
  // custom fields); subtasks are created once the parent exists.
  let templateSubtasks: TemplateSubtask[] = [];
  if (input.templateId) {
    const template: LoadedTemplate = await loadTemplateForCreate(workspaceId, project.id, input.templateId);
    templateSubtasks = template.subtasks;
    const hasOwnDescription = Boolean(input.description?.trim()) || !isEmptyDescription(input.descriptionJson);
    input = {
      ...input,
      type: input.type ?? template.typeKey,
      checklist: input.checklist ?? template.checklist,
      customFields: { ...template.customValues, ...(input.customFields ?? {}) },
      ...(hasOwnDescription ? {} : { description: template.description, descriptionJson: template.descriptionJson }),
    };
  }
  await ensureDefaultStatuses(workspaceId);
  await ensureDefaultTypes(workspaceId);
  let statusRow = input.status ? await resolveStatus(workspaceId, input.status) : await defaultStatus(workspaceId);
  if (!statusRow) throw new ValidationError("Unknown status", { status: "invalid" });
  const typeRow = input.type ? await resolveType(workspaceId, input.type) : await defaultType(workspaceId);
  if (!typeRow) throw new ValidationError("Unknown ticket type", { type: "invalid" });
  if (!input.status) statusRow = await startingStatus(workspaceId, project.id, typeRow.id, statusRow);
  const insertTicket = async (tx: Tx) => {
    const type = typeRow.key;
    const parentId = input.parentId ?? null;
    if (parentId) await lockProjectHierarchy(tx, project.id);
    // Triage intake (B1): API-token creations land in the queue when the
    // project enables it, rotating through the configured triage assignees
    // when the caller supplied none.
    const triageIntake = Boolean(ctx.apiTokenId) && project.triageEnabled;
    let effectiveInput = input;
    if (triageIntake && !input.assigneeId && project.triageAssigneeIds.length > 0) {
      const rotated = await one(
        tx
          .update(P)
          .set({ triageRotationIndex: sql`${P.triageRotationIndex} + 1` })
          .where(eq(P.id, project.id))
          .returning({ index: sql<number>`${P.triageRotationIndex} - 1` }),
      );
      // The next active person in the rotation; nobody when there is none.
      const rotation = project.triageAssigneeIds;
      const before = rotated?.index ?? 0;
      for (let skipped = 0; skipped < rotation.length; skipped += 1) {
        const pick = rotation[(((before + skipped) % rotation.length) + rotation.length) % rotation.length];
        if (!pick || (await assigneeStatus(tx, workspaceId, pick)) !== "active") continue;
        effectiveInput = { ...input, assigneeId: pick };
        // Move past the skipped people too, so the person after them does not get two turns.
        if (skipped > 0) {
          await tx
            .update(P)
            .set({ triageRotationIndex: sql`${P.triageRotationIndex} + ${skipped}` })
            .where(eq(P.id, project.id));
        }
        break;
      }
    }
    await validateParent(tx, typeRow, parentId, project.id);
    await validateLabels(tx, input.labelIds ?? [], project.id);
    await validateRefs(tx, effectiveInput, project.id, workspaceId);
    const customValues = await validateCustomValues(tx, workspaceId, project.id, input.customFields, { requireAll: true });
    const allocated = await one(
      tx
        .update(P)
        .set({ nextTicketNumber: sql`${P.nextTicketNumber} + 1` })
        .where(eq(P.id, project.id))
        .returning({ number: sql<number>`${P.nextTicketNumber} - 1` }),
    );
    if (!allocated) throw new NotFoundError("Project not found");
    // Read the last rank only AFTER the project row update above: that
    // UPDATE takes the project row lock, serializing concurrent creates
    // so two transactions cannot both snapshot the same tail rank.
    const last = await one(
      tx
        .select({ rank: I.rank })
        .from(I)
        // Deleted tickets keep their rank: they can be restored.
        .where(eq(I.projectId, project.id))
        .orderBy(desc(I.rank), desc(I.id))
        .limit(1),
    );
    const values = descriptionValues(input);
    // A subtask follows its parent's sprint unless the caller says otherwise.
    let sprintId = input.sprintId;
    if (sprintId === undefined && parentId) {
      const parent = await one(tx.select({ sprintId: I.sprintId }).from(I).where(eq(I.id, parentId)).limit(1));
      sprintId = parent?.sprintId ?? null;
      // A finished sprint is not inherited.
      if (sprintId) {
        const [sprint] = await tx.select({ state: S.state }).from(S).where(eq(S.id, sprintId)).for("share");
        if (sprint?.state === "completed") sprintId = null;
      }
    }
    const ticket = await one(
      tx
        .insert(I)
        .values({
          projectId: project.id,
          number: allocated.number,
          typeId: typeRow.id,
          parentId,
          title: input.title,
          descriptionJson: values.descriptionJson,
          descriptionText: values.descriptionText,
          statusId: statusRow.id,
          priority: input.priority ?? "medium",
          assigneeId: effectiveInput.assigneeId ?? null,
          reporterId: ctx.userId,
          sprintId,
          releaseId: input.releaseId ?? null,
          componentId: input.componentId ?? null,
          estimate: input.estimate === undefined || input.estimate === null ? null : input.estimate.toFixed(1),
          startDate: input.startDate ?? null,
          dueDate: input.dueDate ?? null,
          inTriage: triageIntake,
          rank: rankBetween(last?.rank ?? null, null),
        })
        .returning(),
    );
    if (!ticket) throw new NotFoundError("Ticket could not be created");
    await writeCustomValues(tx, ticket.id, customValues);
    // A subtask belongs to the same sprint as its parent unless told otherwise.
    if (ticket.sprintId) await recordSprintJoin(tx, ticket.sprintId, ticket.id, ticket.estimate);
    const labelIds = [...new Set(input.labelIds ?? [])];
    if (labelIds.length > 0) await tx.insert(IL).values(labelIds.map((labelId) => ({ ticketId: ticket.id, labelId })));
    // Watch reasons (F5): first subscription wins; explicit inputs are
    // manual, the assignee is "assignee", and the creator is the reporter.
    const watcherReasons = new Map<string, WatchReason>();
    for (const userId of input.watcherIds ?? []) watcherReasons.set(userId, "manual");
    if (effectiveInput.assigneeId) watcherReasons.set(effectiveInput.assigneeId, "assignee");
    watcherReasons.set(ctx.userId, "reporter");
    await tx.insert(IW).values([...watcherReasons.entries()].map(([userId, reason]) => ({ ticketId: ticket.id, userId, reason })));
    // Checklist items seeded at creation (B11); ranks fix the given order.
    let checklistRank: string | null = null;
    for (const item of input.checklist ?? []) {
      checklistRank = rankBetween(checklistRank, null);
      await tx.insert(CI).values({ ticketId: ticket.id, label: item.label, done: item.done ?? false, rank: checklistRank });
    }
    await writeEvent(tx, ticket.id, ctx.userId, "created", { type, title: input.title, ...eventExtra });
    return { key: formatTicketKey(project.key, ticket.number), id: ticket.id };
  };
  const created = outer ? await insertTicket(outer) : await db.transaction(insertTicket);
  return { ...created, projectKey: project.key, templateSubtasks };
}

/** Post-commit half of {@link create}: template subtasks, the detail read-back and automations. */
export async function finishCreate(ctx: Ctx, workspaceId: string, staged: StagedTicket): Promise<TicketDetail> {
  const { key, templateSubtasks, projectKey } = staged;
  // Template subtask scaffolding (B3): each subtask is a normal create, so
  // parent rules and numbering behave as for hand-made subtasks. A failed
  // subtask never hides the created parent — the error names its key.
  let subtaskFailures = 0;
  for (const subtask of templateSubtasks) {
    try {
      await create(ctx, workspaceId, {
        projectKey,
        title: subtask.title,
        type: "subtask",
        parentId: staged.id,
        checklist: subtask.checklist,
      });
    } catch {
      subtaskFailures += 1;
    }
  }
  const detail = await getByKey(ctx, workspaceId, key);
  // Mentions typed in the create dialog notify here; later edits diff against this content.
  const [createdRow] = await db.select({ projectId: I.projectId }).from(I).where(eq(I.id, detail.id)).limit(1);
  if (createdRow) {
    await notifyTicketMentions({
      actorId: ctx.userId,
      workspaceId,
      ticketId: detail.id,
      projectId: createdRow.projectId,
      ticketKey: key,
      ticketTitle: detail.title,
      oldContent: null,
      newContent: detail.descriptionJson,
    });
  }
  const rulesChanged = await fireTicketCreated(workspaceId, detail, ctx.userId);
  if (subtaskFailures > 0) {
    throw new ValidationError(`Created ${key}, but ${subtaskFailures} template subtask(s) could not be created`, {
      templateId: "subtasks_failed",
    });
  }
  // Rules may have adjusted the ticket (e.g. set a field); only then is a
  // second full read needed — otherwise the pre-fire detail is current.
  return rulesChanged ? getByKey(ctx, workspaceId, key) : detail;
}

/**
 * Create an ticket from a template (B3): the caller may override any field;
 * the title falls back to the template's prefilled title when not supplied.
 */
export async function createTicketFromTemplate(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  templateId: string,
  overrides: Omit<CreateTicketInput, "workspaceId" | "projectKey" | "templateId" | "title" | "type"> & {
    title?: string;
    type?: string;
  } = {},
): Promise<TicketDetail> {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:create");
  const template = await loadTemplateForCreate(workspaceId, project.id, templateId);
  const title = overrides.title?.trim() || template.title.trim();
  if (!title) throw new ValidationError("This template has no title — provide one", { title: "required" });
  return create(ctx, workspaceId, {
    ...overrides,
    projectKey,
    templateId,
    title,
    type: overrides.type ?? template.typeKey,
  });
}
