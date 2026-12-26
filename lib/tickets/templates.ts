import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projectFields as PF, ticketTemplates as T, type TemplateChecklistItem, type TemplateSubtask } from "@/db/schema/projects";
import { ticketTypes as IT } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { validateCustomValues } from "@/lib/projects/fields";
import { projectByKey } from "./lookup";
import type { TicketTemplateInput, UpdateTicketTemplateInput } from "./schemas";
import { descriptionValues } from "./validate";

export type TicketTemplateView = {
  id: string;
  name: string;
  typeId: string;
  typeKey: string;
  typeName: string;
  title: string;
  description: string;
  descriptionJson: Record<string, unknown> | null;
  checklist: TemplateChecklistItem[];
  subtasks: TemplateSubtask[];
  customValues: Record<string, unknown>;
  isDefault: boolean;
  createdAt: string;
};

/** What ticket creation merges a template into (see `create()` in lib/tickets/create.ts). */
export type LoadedTemplate = {
  id: string;
  typeKey: string;
  title: string;
  description: string;
  descriptionJson: Record<string, unknown> | null;
  checklist: TemplateChecklistItem[];
  subtasks: TemplateSubtask[];
  customValues: Record<string, unknown>;
};

type TemplateRow = typeof T.$inferSelect & { typeKey: string; typeName: string };

function toView(row: TemplateRow): TicketTemplateView {
  return {
    id: row.id,
    name: row.name,
    typeId: row.typeId,
    typeKey: row.typeKey,
    typeName: row.typeName,
    title: row.title,
    description: row.descriptionText ?? "",
    descriptionJson: row.descriptionJson ?? null,
    checklist: row.checklist ?? [],
    subtasks: row.subtasks ?? [],
    customValues: row.customValues ?? {},
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
  };
}

const COLUMNS = {
  id: T.id,
  workspaceId: T.workspaceId,
  projectId: T.projectId,
  typeId: T.typeId,
  name: T.name,
  title: T.title,
  descriptionJson: T.descriptionJson,
  descriptionText: T.descriptionText,
  checklist: T.checklist,
  subtasks: T.subtasks,
  customValues: T.customValues,
  isDefault: T.isDefault,
  createdBy: T.createdBy,
  createdAt: T.createdAt,
  updatedAt: T.updatedAt,
  typeKey: IT.key,
  typeName: IT.name,
};

/** Templates are project configuration: leads manage them (`project:update`), members only list/use them. */
async function manageGate(ctx: Ctx, workspaceId: string, projectKey: string) {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  assertCan(ctx, "project:update", { workspaceId: project.workspaceId, projectId: project.id });
  return project;
}

async function templateScoped(projectId: string, templateId: string): Promise<TemplateRow> {
  const row = await one(
    db
      .select(COLUMNS)
      .from(T)
      .innerJoin(IT, eq(IT.id, T.typeId))
      .where(and(eq(T.id, templateId), eq(T.projectId, projectId)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Template not found");
  return row;
}

/** All templates for one project, name-ordered; any project viewer may list them (the create dialog does). */
export async function listTicketTemplates(ctx: Ctx, workspaceId: string, projectKey: string): Promise<TicketTemplateView[]> {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  const rows = await db.select(COLUMNS).from(T).innerJoin(IT, eq(IT.id, T.typeId)).where(eq(T.projectId, project.id)).orderBy(asc(T.name));
  return rows.map(toView);
}

function normalizeChecklist(items: { label: string; done?: boolean }[]): TemplateChecklistItem[] {
  if (items.length > 100) throw new ValidationError("A template checklist holds at most 100 items", { checklist: "invalid" });
  return items.map((item) => {
    const label = item.label.trim();
    if (!label || label.length > 500) throw new ValidationError("Checklist labels must be 1–500 characters", { checklist: "invalid" });
    return { label, done: item.done ?? false };
  });
}

function normalizeSubtasks(items: { title: string; checklist?: { label: string; done?: boolean }[] }[]): TemplateSubtask[] {
  if (items.length > 20) throw new ValidationError("A template holds at most 20 subtasks", { subtasks: "invalid" });
  return items.map((item) => {
    const title = item.title.trim();
    if (!title || title.length > 255) throw new ValidationError("Subtask titles must be 1–255 characters", { subtasks: "invalid" });
    return { title, checklist: normalizeChecklist(item.checklist ?? []) };
  });
}

async function typeRowFor(workspaceId: string, typeId: string) {
  const row = await one(
    db
      .select({ id: IT.id })
      .from(IT)
      .where(and(eq(IT.id, typeId), eq(IT.workspaceId, workspaceId)))
      .limit(1),
  );
  if (!row) throw new ValidationError("Unknown ticket type", { typeId: "invalid" });
  return row;
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function nameTaken(projectId: string, name: string, exceptId?: string, executor: Executor = db) {
  const clash = await one(
    executor
      .select({ id: T.id })
      .from(T)
      .where(and(eq(T.projectId, projectId), eq(T.name, name), exceptId ? ne(T.id, exceptId) : undefined))
      .limit(1),
  );
  if (clash) throw new ValidationError("A template with this name already exists in the project", { name: "taken" });
}

/** Clears the default flag on sibling templates of the same project+type (the partial unique index is the backstop). */
async function clearSiblingDefaults(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  projectId: string,
  typeId: string,
  exceptId?: string,
) {
  await tx
    .update(T)
    .set({ isDefault: false })
    .where(and(eq(T.projectId, projectId), eq(T.typeId, typeId), eq(T.isDefault, true), exceptId ? ne(T.id, exceptId) : undefined));
}

export async function createTicketTemplate(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  input: Omit<TicketTemplateInput, "workspaceId" | "projectKey">,
): Promise<TicketTemplateView> {
  const project = await manageGate(ctx, workspaceId, projectKey);
  await typeRowFor(workspaceId, input.typeId);
  await nameTaken(project.id, input.name);
  const checklist = normalizeChecklist(input.checklist);
  const subtasks = normalizeSubtasks(input.subtasks);
  const description = descriptionValues({ description: input.description, descriptionJson: input.descriptionJson ?? null });
  const created = await db.transaction(async (tx) => {
    // Serialize template writes per project so the name check and the
    // one-default-per-type invariant hold under concurrency.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ticket-templates:${project.id}`}))`);
    await nameTaken(project.id, input.name, undefined, tx);
    const customValues = await validateCustomValues(tx, workspaceId, project.id, input.customFields, { requireAll: false });
    const values = Object.fromEntries(customValues.entries());
    if (input.isDefault) await clearSiblingDefaults(tx, project.id, input.typeId);
    const [row] = await tx
      .insert(T)
      .values({
        workspaceId,
        projectId: project.id,
        typeId: input.typeId,
        name: input.name,
        title: input.title,
        descriptionJson: description.descriptionJson,
        descriptionText: description.descriptionText,
        checklist,
        subtasks,
        customValues: values,
        isDefault: input.isDefault,
        createdBy: ctx.userId,
      })
      .returning({ id: T.id });
    if (!row) throw new ValidationError("Template could not be created");
    return row;
  });
  return toView(await templateScoped(project.id, created.id));
}

export async function updateTicketTemplate(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  templateId: string,
  input: Omit<UpdateTicketTemplateInput, "workspaceId" | "projectKey" | "templateId">,
): Promise<TicketTemplateView> {
  const project = await manageGate(ctx, workspaceId, projectKey);
  const existing = await templateScoped(project.id, templateId);
  if (input.name !== undefined && input.name !== existing.name) await nameTaken(project.id, input.name, existing.id);
  const typeId = input.typeId ?? existing.typeId;
  if (input.typeId !== undefined) await typeRowFor(workspaceId, input.typeId);
  const description =
    input.description !== undefined || input.descriptionJson !== undefined
      ? descriptionValues({
          description: input.description ?? existing.descriptionText ?? "",
          descriptionJson: input.descriptionJson === undefined ? existing.descriptionJson : input.descriptionJson,
        })
      : null;
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ticket-templates:${project.id}`}))`);
    if (input.name !== undefined && input.name !== existing.name) await nameTaken(project.id, input.name, existing.id, tx);
    const patch: Partial<typeof T.$inferInsert> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.typeId !== undefined) patch.typeId = input.typeId;
    if (input.title !== undefined) patch.title = input.title;
    if (input.checklist !== undefined) patch.checklist = normalizeChecklist(input.checklist);
    if (input.subtasks !== undefined) patch.subtasks = normalizeSubtasks(input.subtasks);
    if (description) {
      patch.descriptionText = description.descriptionText;
      patch.descriptionJson = description.descriptionJson;
    }
    if (input.customFields !== undefined) {
      const customValues = await validateCustomValues(tx, workspaceId, project.id, input.customFields, { requireAll: false });
      patch.customValues = Object.fromEntries(customValues.entries());
    }
    const makingDefault = input.isDefault === true;
    if (input.isDefault !== undefined) patch.isDefault = input.isDefault;
    if (makingDefault) await clearSiblingDefaults(tx, project.id, typeId, existing.id);
    if (Object.keys(patch).length > 0) {
      await tx.update(T).set(patch).where(eq(T.id, existing.id));
    }
  });
  return toView(await templateScoped(project.id, existing.id));
}

export async function deleteTicketTemplate(ctx: Ctx, workspaceId: string, projectKey: string, templateId: string): Promise<{ id: string }> {
  const project = await manageGate(ctx, workspaceId, projectKey);
  const existing = await templateScoped(project.id, templateId);
  await db.delete(T).where(eq(T.id, existing.id));
  return { id: existing.id };
}

/** Marks a template the per-type default for new tickets (clears the previous one). */
export async function setDefaultTicketTemplate(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  templateId: string,
): Promise<TicketTemplateView> {
  const project = await manageGate(ctx, workspaceId, projectKey);
  const existing = await templateScoped(project.id, templateId);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ticket-templates:${project.id}`}))`);
    await clearSiblingDefaults(tx, project.id, existing.typeId, existing.id);
    await tx.update(T).set({ isDefault: true }).where(eq(T.id, existing.id));
  });
  return toView(await templateScoped(project.id, existing.id));
}

/**
 * Loads a template for ticket creation, scoped to the project. Custom values
 * for fields archived since the template was written are dropped (the field
 * no longer exists for new tickets); everything else is returned as authored.
 */
export async function loadTemplateForCreate(workspaceId: string, projectId: string, templateId: string): Promise<LoadedTemplate> {
  const row = await one(
    db
      .select(COLUMNS)
      .from(T)
      .innerJoin(IT, eq(IT.id, T.typeId))
      .where(and(eq(T.id, templateId), eq(T.projectId, projectId), eq(T.workspaceId, workspaceId)))
      .limit(1),
  );
  if (!row) throw new ValidationError("Unknown template", { templateId: "invalid" });
  const activeFields = await db
    .select({ id: PF.id })
    .from(PF)
    .where(and(eq(PF.projectId, projectId), isNull(PF.archivedAt)));
  const active = new Set(activeFields.map((field) => field.id));
  const customValues = Object.fromEntries(Object.entries(row.customValues ?? {}).filter(([fieldId]) => active.has(fieldId)));
  return {
    id: row.id,
    typeKey: row.typeKey,
    title: row.title,
    description: row.descriptionText ?? "",
    descriptionJson: row.descriptionJson ?? null,
    checklist: row.checklist ?? [],
    subtasks: row.subtasks ?? [],
    customValues,
  };
}
