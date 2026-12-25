import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { labels as L, projects as P, projectFields } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I, ticketLabels as IL, ticketWatchers as IW } from "@/db/schema/tickets";
import { ticketTypes as IT, memberships as M, statuses as ST } from "@/db/schema/workspaces";
import { fireTicketFieldsChanged, fireTicketUpdated } from "@/lib/automations/triggers";
import { one } from "@/lib/db/one";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyTicketMentions } from "@/lib/mentions";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { readCustomValues, validateCustomValues, writeCustomValues } from "@/lib/projects/fields";
import { isValidRank } from "@/lib/rank";
import { recordSprintJoin, recordSprintLeave } from "@/lib/sprints/history";
import { now } from "@/lib/time";
import { formatTicketKey } from "@/lib/utils";
import { resolveStatus } from "@/lib/workspaces/statuses";
import { ensureDefaultTypes, resolveType } from "@/lib/workspaces/ticket-types";
import { transitionsForType } from "@/lib/workspaces/transitions";
import { blockerKey, listOpenBlockers, visibleBlockers } from "./blockers";
import { splitKey, ticketByKey } from "./lookup";
import { buildDetail, getByKey, writeEvent } from "./read-model";
import type { UpdateTicketInput } from "./schemas";
import type { Change, DetailRow, TicketDetail, TicketEvent } from "./types";
import { descriptionValues, validateLabels, validateParent, validateRefs } from "./validate";
import { projectViewerIds } from "./viewers";

export async function update(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: Omit<UpdateTicketInput, "workspaceId" | "key">,
): Promise<TicketDetail> {
  const { ticket, project } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  const expected = input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : null;
  if (expected && Number.isNaN(expected.getTime())) throw new ValidationError("Invalid save marker");
  // Start ≤ due is judged on the post-update merged values: changing only
  // one side must still clear the other side already stored.
  const mergedStartDate = input.startDate !== undefined ? input.startDate : ticket.startDate;
  const mergedDueDate = input.dueDate !== undefined ? input.dueDate : ticket.dueDate;
  if (mergedStartDate && mergedDueDate && mergedStartDate > mergedDueDate) {
    throw new ValidationError("Start date must be on or before the due date", { startDate: "start_after_due" });
  }
  const [currentStatus] = await db
    .select()
    .from(ST)
    .where(eq(ST.id, ticket.statusId ?? ""))
    .limit(1);
  const targetStatus = input.status !== undefined ? await resolveStatus(workspaceId, input.status) : null;
  if (input.status !== undefined && !targetStatus) throw new ValidationError("Unknown status", { status: "invalid" });
  if (input.rank !== undefined && !isValidRank(input.rank)) throw new ValidationError("Invalid rank", { rank: "invalid" });
  const [currentType] = await db
    .select()
    .from(IT)
    .where(eq(IT.id, ticket.typeId ?? ""))
    .limit(1);
  if (input.type !== undefined) await ensureDefaultTypes(workspaceId);
  const targetType = input.type !== undefined ? await resolveType(workspaceId, input.type) : null;
  if (input.type !== undefined && !targetType) throw new ValidationError("Unknown ticket type", { type: "invalid" });
  const effectiveType = targetType ?? currentType ?? { key: "task", name: "Task", parentRule: "epic_child" as const };
  // Captured for the mention notifications, which run after the commit (the transaction's `changes` is scoped to it).
  // A holder object, because TypeScript does not track assignments made inside the transaction callback.
  const descriptionChange: { value: { oldContent: unknown; newContent: unknown } | null } = { value: null };
  const changedFields: string[] = [];
  const updatedKey = await db.transaction(async (tx) => {
    const type = effectiveType.key;
    const parentId = input.parentId === undefined ? ticket.parentId : input.parentId;
    // Validate only what this update changes. Stored values can go stale (a deleted
    // parent, an assignee who left the workspace) and must not block other edits.
    const changed = <T>(next: T | undefined, current: T) => (next === current ? undefined : next);
    if (changed(input.parentId, ticket.parentId) !== undefined || (targetType && targetType.id !== ticket.typeId)) {
      await validateParent(tx, effectiveType, parentId, project.id, ticket.id);
    }
    await validateLabels(tx, input.labelIds ?? [], project.id);
    await validateRefs(
      tx,
      {
        assigneeId: changed(input.assigneeId, ticket.assigneeId),
        sprintId: changed(input.sprintId, ticket.sprintId),
        releaseId: changed(input.releaseId, ticket.releaseId),
        componentId: changed(input.componentId, ticket.componentId),
      },
      project.id,
      workspaceId,
    );
    const changes: Partial<DetailRow> = {};
    const events: Change[] = [];
    const field = (name: string, from: unknown, to: unknown) => events.push({ type: "field_changed", payload: { field: name, from, to } });
    if (input.title !== undefined && input.title !== ticket.title) {
      changes.title = input.title;
      field("title", ticket.title, input.title);
    }
    if (targetType && targetType.id !== ticket.typeId) {
      changes.typeId = targetType.id;
      field("type", currentType?.key ?? type, targetType.key);
    }
    if (input.parentId !== undefined && input.parentId !== ticket.parentId) {
      changes.parentId = parentId;
      field("parentId", ticket.parentId, parentId);
    }
    if (input.priority !== undefined && input.priority !== ticket.priority) {
      changes.priority = input.priority;
      field("priority", ticket.priority, input.priority);
    }
    // Status transition rules (D2): a type with configured edges only moves
    // along them, and the edge's required fields must hold values after this
    // update applies. Types without edges stay unrestricted.
    if (targetStatus && targetStatus.id !== ticket.statusId) {
      // Keys of the open blockers an override was hand-confirmed past, for the
      // status_changed event; stays null when no override was needed or used.
      let blockedOverrideKeys: string[] | null = null;
      const typeRowId = (effectiveType as { id?: unknown }).id;
      if (typeof typeRowId === "string") {
        const transitions = await transitionsForType(tx, typeRowId);
        if (transitions.length > 0) {
          const edge = transitions.find((row) => row.fromStatusId === ticket.statusId && row.toStatusId === targetStatus.id);
          if (!edge) {
            throw new ValidationError(
              `"${currentStatus?.name ?? "Current"}" → "${targetStatus.name}" is not an allowed transition for ${type} tickets`,
              { status: "transition_not_allowed" },
            );
          }
          const required = edge.requiredFields ?? [];
          if (required.length > 0) {
            const description =
              input.description !== undefined || input.descriptionJson !== undefined
                ? descriptionValues(input).descriptionText
                : ticket.descriptionText;
            const labelCount =
              input.labelIds !== undefined
                ? new Set(input.labelIds).size
                : (await tx.select({ labelId: IL.labelId }).from(IL).where(eq(IL.ticketId, ticket.id))).length;
            const present: Record<string, boolean> = {
              title: (input.title ?? ticket.title).trim().length > 0,
              description: Boolean(description?.trim()),
              assigneeId: (input.assigneeId !== undefined ? input.assigneeId : ticket.assigneeId) != null,
              startDate: mergedStartDate != null,
              dueDate: mergedDueDate != null,
              estimate: (input.estimate !== undefined ? input.estimate : ticket.estimate === null ? null : Number(ticket.estimate)) != null,
              labels: labelCount > 0,
            };
            const missing = required.filter((field) => !present[field]);
            if (missing.length > 0) {
              throw new ValidationError(
                `This transition requires a value for: ${missing.join(", ")}`,
                Object.fromEntries([...missing.map((field) => [field, "required"]), ["status", "transition_requires_fields"]]),
              );
            }
          }
        }
      }
      // Enforced blocking: entering a Done-category status is refused while
      // blockers are open, unless a project lead (or workspace owner)
      // hand-confirms with confirmBlocked. Done -> done moves and targets in
      // other categories are unaffected. The refusal names only blockers the
      // caller can view; the count always covers every open blocker.
      if (targetStatus.category === "done" && currentStatus?.category !== "done") {
        const blockers = await listOpenBlockers(tx, workspaceId, ticket.id);
        if (blockers.length > 0) {
          const visible = visibleBlockers(ctx, workspaceId, blockers);
          if (!input.confirmBlocked) {
            const named = visible.slice(0, 5).map((blocker) => `${blockerKey(blocker)} (${blocker.title})`);
            const hidden = blockers.length - visible.length;
            const suffix = hidden > 0 ? ` and ${hidden} more open blocker${hidden === 1 ? "" : "s"}` : "";
            throw new ValidationError(
              named.length > 0
                ? `Cannot move to ${targetStatus.name} while blocked by open tickets: ${named.join(", ")}${suffix}`
                : `Cannot move to ${targetStatus.name} while blocked by open tickets${suffix}`,
              { status: "blocked_by_open_tickets" },
            );
          }
          assertCan(ctx, "ticket:overrideBlocked", { workspaceId, projectId: project.id });
          blockedOverrideKeys = visible.map(blockerKey);
        }
      }
      changes.statusId = targetStatus.id;
      changes.resolvedAt = targetStatus.category === "done" ? (currentStatus?.category === "done" ? ticket.resolvedAt : new Date()) : null;
      events.push({
        type: "status_changed",
        payload: {
          field: "status",
          from: currentStatus?.key ?? "todo",
          to: targetStatus.key,
          toCategory: targetStatus.category,
          fromCategory: currentStatus?.category ?? "todo",
          ...(blockedOverrideKeys ? { blockedOverride: true, blockerKeys: blockedOverrideKeys } : {}),
        },
      });
    }
    if (input.assigneeId !== undefined && input.assigneeId !== ticket.assigneeId) {
      changes.assigneeId = input.assigneeId;
      field("assigneeId", ticket.assigneeId, input.assigneeId);
      if (input.assigneeId)
        await tx.insert(IW).values({ ticketId: ticket.id, userId: input.assigneeId, reason: "assignee" }).onConflictDoNothing();
    }
    if (input.sprintId !== undefined && input.sprintId !== ticket.sprintId) {
      changes.sprintId = input.sprintId;
      field("sprintId", ticket.sprintId, input.sprintId);
      // Moving closes the open history row and opens one for the new sprint, so the
      // sprint's history always says which tickets belonged to it and when.
      const estimate = "estimate" in changes ? (changes.estimate ?? null) : (ticket.estimate ?? null);
      if (input.sprintId) await recordSprintJoin(tx, input.sprintId, ticket.id, estimate);
      else await recordSprintLeave(tx, ticket.id);
    }

    if (input.releaseId !== undefined && input.releaseId !== ticket.releaseId) {
      changes.releaseId = input.releaseId;
      field("releaseId", ticket.releaseId, input.releaseId);
    }
    if (input.componentId !== undefined && input.componentId !== ticket.componentId) {
      changes.componentId = input.componentId;
      field("componentId", ticket.componentId, input.componentId);
    }
    if (input.rank !== undefined && input.rank !== ticket.rank) {
      changes.rank = input.rank;
      field("rank", ticket.rank, input.rank);
    }
    if (input.estimate !== undefined && (ticket.estimate === null ? null : Number(ticket.estimate)) !== input.estimate) {
      changes.estimate = input.estimate.toFixed(1);
      field("estimate", ticket.estimate, input.estimate);
    }
    if (input.dueDate !== undefined && input.dueDate !== ticket.dueDate) {
      changes.dueDate = input.dueDate;
      field("dueDate", ticket.dueDate, input.dueDate);
    }
    if (input.startDate !== undefined && input.startDate !== ticket.startDate) {
      changes.startDate = input.startDate;
      field("startDate", ticket.startDate, input.startDate);
    }
    if (input.customFields !== undefined) {
      const normalized = await validateCustomValues(tx, workspaceId, project.id, input.customFields, { requireAll: false });
      const currentValues = (await readCustomValues([ticket.id], tx)).get(ticket.id) ?? {};
      const fieldRows = await tx.select().from(projectFields).where(eq(projectFields.projectId, project.id));
      const byId = new Map(fieldRows.map((row) => [row.id, row]));
      for (const [fieldId, value] of normalized) {
        const before = currentValues[fieldId] ?? null;
        if (JSON.stringify(before) !== JSON.stringify(value)) {
          const definition = byId.get(fieldId);
          events.push({
            type: "field_changed",
            payload: { field: `custom:${definition?.key ?? fieldId}`, label: definition?.label, from: before, to: value },
          });
        }
      }
      await writeCustomValues(tx, ticket.id, normalized);
    }
    if (input.description !== undefined || input.descriptionJson !== undefined) {
      const values = descriptionValues(input);
      if (
        values.descriptionText !== ticket.descriptionText ||
        JSON.stringify(values.descriptionJson) !== JSON.stringify(ticket.descriptionJson)
      ) {
        changes.descriptionText = values.descriptionText;
        changes.descriptionJson = values.descriptionJson;
        descriptionChange.value = { oldContent: ticket.descriptionJson, newContent: values.descriptionJson };
        field("description", ticket.descriptionText, values.descriptionText);
      }
    }
    if (Object.keys(changes).length > 0) {
      const conditions = [eq(I.id, ticket.id), eq(I.projectId, project.id), isNull(I.deletedAt)];
      if (expected) {
        // The save marker is compared inside the UPDATE itself, so two writers cannot
        // both win. Milliseconds only: a JS Date cannot carry Postgres microseconds.
        conditions.push(sql`date_trunc('millisecond', ${I.updatedAt}) = date_trunc('millisecond', ${expected}::timestamptz)`);
      }
      const updated = await tx
        .update(I)
        .set(changes)
        .where(and(...conditions))
        .returning({ id: I.id });
      if (updated.length === 0) {
        throw new ConflictError(
          "This ticket changed while you were editing. Your text is still here — reload to see the other change, then save again.",
        );
      }
    }
    if (input.labelIds) {
      const next = [...new Set(input.labelIds)];
      const current = new Set(
        (await tx.select({ labelId: IL.labelId }).from(IL).where(eq(IL.ticketId, ticket.id))).map((row) => row.labelId),
      );
      const added = next.filter((id) => !current.has(id));
      const removed = [...current].filter((id) => !next.includes(id));
      if (added.length > 0) await tx.insert(IL).values(added.map((labelId) => ({ ticketId: ticket.id, labelId })));
      for (const labelId of removed) await tx.delete(IL).where(and(eq(IL.ticketId, ticket.id), eq(IL.labelId, labelId)));
      for (const labelId of added) events.push({ type: "label_added", payload: { labelId } });
      for (const labelId of removed) events.push({ type: "label_removed", payload: { labelId } });
    }
    for (const event of events) {
      await writeEvent(tx, ticket.id, ctx.userId, event.type, event.payload);
      // Label events carry no field name.
      changedFields.push(event.type.startsWith("label_") ? "label" : String(event.payload.field));
    }
    return key;
  });
  const recipients: { userId: string; type: "assigned" | "status_changed" }[] = [];
  if (input.assigneeId && input.assigneeId !== ticket.assigneeId && input.assigneeId !== ctx.userId) {
    recipients.push({ userId: input.assigneeId, type: "assigned" });
  }
  if (targetStatus && targetStatus.id !== ticket.statusId) {
    const watchers = await db.select({ userId: IW.userId }).from(IW).where(eq(IW.ticketId, ticket.id));
    for (const watcher of watchers) {
      if (watcher.userId !== ctx.userId) recipients.push({ userId: watcher.userId, type: "status_changed" });
    }
  }
  await Promise.all(
    recipients.map((recipient) =>
      notifyUser({
        userId: recipient.userId,
        workspaceId,
        actorId: ctx.userId,
        type: recipient.type,
        ticketId: ticket.id,
        payload: { key: formatTicketKey(project.key, ticket.number), title: ticket.title },
      }),
    ),
  );
  if (descriptionChange.value) {
    await notifyTicketMentions({
      actorId: ctx.userId,
      workspaceId,
      ticketId: ticket.id,
      projectId: ticket.projectId,
      ticketKey: formatTicketKey(project.key, ticket.number),
      ticketTitle: ticket.title,
      oldContent: descriptionChange.value.oldContent,
      newContent: descriptionChange.value.newContent,
    });
  }
  const detail = await getByKey(ctx, workspaceId, updatedKey);
  const statusChanged = !!targetStatus && targetStatus.id !== ticket.statusId;
  const assigned = input.assigneeId !== undefined && input.assigneeId !== ticket.assigneeId && !!input.assigneeId;
  let rulesChanged = false;
  if (detail.updatedAt !== ticket.updatedAt.toISOString()) {
    rulesChanged = await fireTicketUpdated(workspaceId, detail, { statusChanged, assigned }, ctx.userId);
  }
  // Separate check: a label or custom-field edit leaves the ticket row untouched.
  rulesChanged = (await fireTicketFieldsChanged(workspaceId, detail, changedFields, ctx.userId)) || rulesChanged;
  // Rules may have adjusted the ticket further; only then refetch.
  return rulesChanged ? getByKey(ctx, workspaceId, updatedKey) : detail;
}

export async function setStatus(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  status: string,
  options: { confirmBlocked?: boolean } = {},
): Promise<TicketDetail> {
  return update(ctx, workspaceId, key, { status, confirmBlocked: options.confirmBlocked });
}

export async function archive(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  /** Triage decline/merge only needs edit rights; ordinary deletes keep the stricter rule. */
  options: { action?: "ticket:delete" | "ticket:edit" } = {},
): Promise<TicketDetail> {
  const { ticket, project } = await ticketByKey(ctx, workspaceId, key, options.action ?? "ticket:delete");
  const detail = await buildDetail(ctx, workspaceId, ticket);
  const actor = await one(db.select({ name: U.name }).from(U).where(eq(U.id, ctx.userId)).limit(1));
  await db.transaction(async (tx) => {
    await tx
      .update(I)
      .set({ deletedAt: now() })
      .where(and(eq(I.id, ticket.id), eq(I.projectId, project.id), isNull(I.deletedAt)));
    await recordSprintLeave(tx, ticket.id);
    await writeEvent(tx, ticket.id, ctx.userId, "field_changed", { field: "deleted", from: false, to: true });
  });
  const deleted: TicketEvent = {
    id: "deleted",
    actor: { id: ctx.userId, name: actor?.name ?? "Unknown" },
    type: "deleted",
    payload: {},
    createdAt: now().toISOString(),
  };
  return { ...detail, events: [deleted, ...detail.events] };
}

export async function toggleWatcher(ctx: Ctx, workspaceId: string, key: string): Promise<TicketDetail> {
  const { ticket } = await ticketByKey(ctx, workspaceId, key, "ticket:view");
  await db.transaction(async (tx) => {
    const scope = and(eq(IW.ticketId, ticket.id), eq(IW.userId, ctx.userId));
    const [inserted] = await tx
      .insert(IW)
      .values({ ticketId: ticket.id, userId: ctx.userId, reason: "manual" })
      .onConflictDoNothing()
      .returning({ userId: IW.userId });
    if (!inserted) await tx.delete(IW).where(scope);
  });
  return getByKey(ctx, workspaceId, key);
}

/**
 * Subscribe or unsubscribe another user (F2). The caller needs ticket:edit;
 * the target must be a workspace member who can view the project — on a
 * restricted project only listed members (or workspace owners) qualify, so
 * watching never leaks an ticket to someone who cannot open it.
 */
export async function setWatcher(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetUserId: string,
  watching: boolean,
): Promise<TicketDetail> {
  const { ticket, project } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  const [membership] = await db
    .select({ role: M.role })
    .from(M)
    .where(and(eq(M.workspaceId, workspaceId), eq(M.userId, targetUserId)))
    .limit(1);
  if (!membership) throw new ValidationError("Watcher must be a workspace member", { userId: "invalid" });
  const [viewer] = await projectViewerIds(db, workspaceId, project.id, [targetUserId]);
  if (!viewer) throw new ValidationError("Watcher cannot view this project", { userId: "invalid" });
  await db.transaction(async (tx) => {
    if (watching) await tx.insert(IW).values({ ticketId: ticket.id, userId: targetUserId, reason: "manual" }).onConflictDoNothing();
    else await tx.delete(IW).where(and(eq(IW.ticketId, ticket.id), eq(IW.userId, targetUserId)));
  });
  return getByKey(ctx, workspaceId, key);
}

/**
 * Restore a soft-deleted (archived) ticket from trash (A12a). Uses the same
 * permission as delete (owner, or the reporter for members) and loads the
 * row including deleted ones, scoped to its project like every other path.
 */
export async function restoreTicket(ctx: Ctx, workspaceId: string, key: string): Promise<TicketDetail> {
  const { projectKey, number } = splitKey(key);
  const project = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)))
    .limit(1)
    .then((rows) => rows[0]);
  if (!project) throw new NotFoundError("Project not found");
  const [ticket] = await db
    .select({ id: I.id, reporterId: I.reporterId, sprintId: I.sprintId, estimate: I.estimate })
    .from(I)
    .where(and(eq(I.projectId, project.id), eq(I.number, number), isNotNull(I.deletedAt)))
    .limit(1);
  if (!ticket) throw new NotFoundError("Ticket not found");
  assertCan(ctx, "ticket:delete", { workspaceId, projectId: project.id, ownerId: ticket.reporterId });
  await db.transaction(async (tx) => {
    await tx.update(I).set({ deletedAt: null }).where(eq(I.id, ticket.id));
    if (ticket.sprintId) {
      // Locked so a concurrent completion cannot finish the sprint between this check and the join.
      const [sprint] = await tx.select({ state: S.state }).from(S).where(eq(S.id, ticket.sprintId)).for("update");
      if (sprint && sprint.state !== "completed") await recordSprintJoin(tx, ticket.sprintId, ticket.id, ticket.estimate);
      // The sprint finished while the ticket was in the trash: it returns to the backlog.
      else await tx.update(I).set({ sprintId: null }).where(eq(I.id, ticket.id));
    }
    await writeEvent(tx, ticket.id, ctx.userId, "field_changed", { field: "deleted", from: true, to: false });
  });
  return getByKey(ctx, workspaceId, key);
}

async function labelMutation(ctx: Ctx, workspaceId: string, key: string, labelId: string, add: boolean): Promise<TicketDetail> {
  const { ticket, project } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  const label = await one(
    db
      .select({ id: L.id })
      .from(L)
      .where(and(eq(L.id, labelId), eq(L.projectId, project.id)))
      .limit(1),
  );
  if (!label) throw new ValidationError("Label must belong to the ticket's project", { labelId: "invalid" });
  const changed = await db.transaction(async (tx) => {
    const rows = add
      ? await tx.insert(IL).values({ ticketId: ticket.id, labelId }).onConflictDoNothing().returning({ id: IL.labelId })
      : await tx
          .delete(IL)
          .where(and(eq(IL.ticketId, ticket.id), eq(IL.labelId, labelId)))
          .returning({ id: IL.labelId });
    await writeEvent(tx, ticket.id, ctx.userId, add ? "label_added" : "label_removed", { labelId });
    return rows.length > 0;
  });
  const detail = await getByKey(ctx, workspaceId, key);
  const rulesChanged = changed && (await fireTicketFieldsChanged(workspaceId, detail, ["label"], ctx.userId));
  return rulesChanged ? getByKey(ctx, workspaceId, key) : detail;
}

export async function addLabel(ctx: Ctx, workspaceId: string, key: string, labelId: string): Promise<TicketDetail> {
  return labelMutation(ctx, workspaceId, key, labelId, true);
}

export async function removeLabel(ctx: Ctx, workspaceId: string, key: string, labelId: string): Promise<TicketDetail> {
  return labelMutation(ctx, workspaceId, key, labelId, false);
}
