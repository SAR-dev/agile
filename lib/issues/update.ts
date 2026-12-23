import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueLabels as IL, issueWatchers as IW } from "@/db/schema/issues";
import { labels as L, projects as P, projectMembers as PM, projectFields } from "@/db/schema/projects";
import { issueTypes as IT, memberships as M, statuses as ST } from "@/db/schema/workspaces";
import { fireIssueFieldsChanged, fireIssueUpdated } from "@/lib/automations/triggers";
import { one } from "@/lib/db/one";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyIssueMentions } from "@/lib/mentions";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { readCustomValues, validateCustomValues, writeCustomValues } from "@/lib/projects/fields";
import { isValidRank } from "@/lib/rank";
import { recordSprintJoin, recordSprintLeave } from "@/lib/sprints/history";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import { ensureDefaultTypes, resolveType } from "@/lib/workspaces/issue-types";
import { resolveStatus } from "@/lib/workspaces/statuses";
import { transitionsForType } from "@/lib/workspaces/transitions";
import { blockerKey, listOpenBlockers, visibleBlockers } from "./blockers";
import { issueByKey, splitKey } from "./lookup";
import { buildDetail, getByKey, writeEvent } from "./read-model";
import type { UpdateIssueInput } from "./schemas";
import type { Change, DetailRow, IssueDetail, IssueEvent } from "./types";
import { descriptionValues, validateLabels, validateParent, validateRefs } from "./validate";

export async function update(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: Omit<UpdateIssueInput, "workspaceId" | "key">,
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const expected = input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : null;
  if (expected && Number.isNaN(expected.getTime())) throw new ValidationError("Invalid save marker");
  // Start ≤ due is judged on the post-update merged values: changing only
  // one side must still clear the other side already stored.
  const mergedStartDate = input.startDate !== undefined ? input.startDate : issue.startDate;
  const mergedDueDate = input.dueDate !== undefined ? input.dueDate : issue.dueDate;
  if (mergedStartDate && mergedDueDate && mergedStartDate > mergedDueDate) {
    throw new ValidationError("Start date must be on or before the due date", { startDate: "start_after_due" });
  }
  const [currentStatus] = await db
    .select()
    .from(ST)
    .where(eq(ST.id, issue.statusId ?? ""))
    .limit(1);
  const targetStatus = input.status !== undefined ? await resolveStatus(workspaceId, input.status) : null;
  if (input.status !== undefined && !targetStatus) throw new ValidationError("Unknown status", { status: "invalid" });
  if (input.rank !== undefined && !isValidRank(input.rank)) throw new ValidationError("Invalid rank", { rank: "invalid" });
  const [currentType] = await db
    .select()
    .from(IT)
    .where(eq(IT.id, issue.typeId ?? ""))
    .limit(1);
  if (input.type !== undefined) await ensureDefaultTypes(workspaceId);
  const targetType = input.type !== undefined ? await resolveType(workspaceId, input.type) : null;
  if (input.type !== undefined && !targetType) throw new ValidationError("Unknown issue type", { type: "invalid" });
  const effectiveType = targetType ?? currentType ?? { key: "task", name: "Task", parentRule: "epic_child" as const };
  // Captured for the mention notifications, which run after the commit (the transaction's `changes` is scoped to it).
  // A holder object, because TypeScript does not track assignments made inside the transaction callback.
  const descriptionChange: { value: { oldContent: unknown; newContent: unknown } | null } = { value: null };
  const changedFields: string[] = [];
  const updatedKey = await db.transaction(async (tx) => {
    const type = effectiveType.key;
    const parentId = input.parentId === undefined ? issue.parentId : input.parentId;
    await validateParent(tx, effectiveType, parentId, project.id, issue.id);
    await validateLabels(tx, input.labelIds ?? [], project.id);
    await validateRefs(
      tx,
      {
        assigneeId: input.assigneeId === undefined ? issue.assigneeId : input.assigneeId,
        sprintId: input.sprintId === undefined ? issue.sprintId : input.sprintId,
        releaseId: input.releaseId === undefined ? issue.releaseId : input.releaseId,
        componentId: input.componentId === undefined ? issue.componentId : input.componentId,
      },
      project.id,
      workspaceId,
    );
    const changes: Partial<DetailRow> = {};
    const events: Change[] = [];
    const field = (name: string, from: unknown, to: unknown) => events.push({ type: "field_changed", payload: { field: name, from, to } });
    if (input.title !== undefined && input.title !== issue.title) {
      changes.title = input.title;
      field("title", issue.title, input.title);
    }
    if (targetType && targetType.id !== issue.typeId) {
      changes.typeId = targetType.id;
      field("type", currentType?.key ?? type, targetType.key);
    }
    if (input.parentId !== undefined && input.parentId !== issue.parentId) {
      changes.parentId = parentId;
      field("parentId", issue.parentId, parentId);
    }
    if (input.priority !== undefined && input.priority !== issue.priority) {
      changes.priority = input.priority;
      field("priority", issue.priority, input.priority);
    }
    // Status transition rules (D2): a type with configured edges only moves
    // along them, and the edge's required fields must hold values after this
    // update applies. Types without edges stay unrestricted.
    if (targetStatus && targetStatus.id !== issue.statusId) {
      // Keys of the open blockers an override was hand-confirmed past, for the
      // status_changed event; stays null when no override was needed or used.
      let blockedOverrideKeys: string[] | null = null;
      const typeRowId = (effectiveType as { id?: unknown }).id;
      if (typeof typeRowId === "string") {
        const transitions = await transitionsForType(tx, typeRowId);
        if (transitions.length > 0) {
          const edge = transitions.find((row) => row.fromStatusId === issue.statusId && row.toStatusId === targetStatus.id);
          if (!edge) {
            throw new ValidationError(
              `"${currentStatus?.name ?? "Current"}" → "${targetStatus.name}" is not an allowed transition for ${type} issues`,
              { status: "transition_not_allowed" },
            );
          }
          const required = edge.requiredFields ?? [];
          if (required.length > 0) {
            const description =
              input.description !== undefined || input.descriptionJson !== undefined
                ? descriptionValues(input).descriptionText
                : issue.descriptionText;
            const labelCount =
              input.labelIds !== undefined
                ? new Set(input.labelIds).size
                : (await tx.select({ labelId: IL.labelId }).from(IL).where(eq(IL.issueId, issue.id))).length;
            const present: Record<string, boolean> = {
              title: (input.title ?? issue.title).trim().length > 0,
              description: Boolean(description?.trim()),
              assigneeId: (input.assigneeId !== undefined ? input.assigneeId : issue.assigneeId) != null,
              startDate: mergedStartDate != null,
              dueDate: mergedDueDate != null,
              estimate: (input.estimate !== undefined ? input.estimate : issue.estimate === null ? null : Number(issue.estimate)) != null,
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
        const blockers = await listOpenBlockers(tx, workspaceId, issue.id);
        if (blockers.length > 0) {
          const visible = visibleBlockers(ctx, workspaceId, blockers);
          if (!input.confirmBlocked) {
            const named = visible.slice(0, 5).map((blocker) => `${blockerKey(blocker)} (${blocker.title})`);
            const hidden = blockers.length - visible.length;
            const suffix = hidden > 0 ? ` and ${hidden} more open blocker${hidden === 1 ? "" : "s"}` : "";
            throw new ValidationError(
              named.length > 0
                ? `Cannot move to ${targetStatus.name} while blocked by open issues: ${named.join(", ")}${suffix}`
                : `Cannot move to ${targetStatus.name} while blocked by open issues${suffix}`,
              { status: "blocked_by_open_issues" },
            );
          }
          assertCan(ctx, "issue:overrideBlocked", { workspaceId, projectId: project.id });
          blockedOverrideKeys = visible.map(blockerKey);
        }
      }
      changes.statusId = targetStatus.id;
      changes.resolvedAt = targetStatus.category === "done" ? (currentStatus?.category === "done" ? issue.resolvedAt : new Date()) : null;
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
    if (input.assigneeId !== undefined && input.assigneeId !== issue.assigneeId) {
      changes.assigneeId = input.assigneeId;
      field("assigneeId", issue.assigneeId, input.assigneeId);
      if (input.assigneeId)
        await tx.insert(IW).values({ issueId: issue.id, userId: input.assigneeId, reason: "assignee" }).onConflictDoNothing();
    }
    if (input.sprintId !== undefined && input.sprintId !== issue.sprintId) {
      changes.sprintId = input.sprintId;
      field("sprintId", issue.sprintId, input.sprintId);
      // Moving closes the open history row and opens one for the new sprint, so the
      // sprint's history always says which issues belonged to it and when.
      const estimate = "estimate" in changes ? (changes.estimate ?? null) : (issue.estimate ?? null);
      if (input.sprintId) await recordSprintJoin(tx, input.sprintId, issue.id, estimate);
      else await recordSprintLeave(tx, issue.id);
    }

    if (input.releaseId !== undefined && input.releaseId !== issue.releaseId) {
      changes.releaseId = input.releaseId;
      field("releaseId", issue.releaseId, input.releaseId);
    }
    if (input.componentId !== undefined && input.componentId !== issue.componentId) {
      changes.componentId = input.componentId;
      field("componentId", issue.componentId, input.componentId);
    }
    if (input.rank !== undefined && input.rank !== issue.rank) {
      changes.rank = input.rank;
      field("rank", issue.rank, input.rank);
    }
    if (input.estimate !== undefined && (issue.estimate === null ? null : Number(issue.estimate)) !== input.estimate) {
      changes.estimate = input.estimate.toFixed(1);
      field("estimate", issue.estimate, input.estimate);
    }
    if (input.dueDate !== undefined && input.dueDate !== issue.dueDate) {
      changes.dueDate = input.dueDate;
      field("dueDate", issue.dueDate, input.dueDate);
    }
    if (input.startDate !== undefined && input.startDate !== issue.startDate) {
      changes.startDate = input.startDate;
      field("startDate", issue.startDate, input.startDate);
    }
    if (input.customFields !== undefined) {
      const normalized = await validateCustomValues(tx, workspaceId, project.id, input.customFields, { requireAll: false });
      const currentValues = (await readCustomValues([issue.id], tx)).get(issue.id) ?? {};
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
      await writeCustomValues(tx, issue.id, normalized);
    }
    if (input.description !== undefined || input.descriptionJson !== undefined) {
      const values = descriptionValues(input);
      if (
        values.descriptionText !== issue.descriptionText ||
        JSON.stringify(values.descriptionJson) !== JSON.stringify(issue.descriptionJson)
      ) {
        changes.descriptionText = values.descriptionText;
        changes.descriptionJson = values.descriptionJson;
        descriptionChange.value = { oldContent: issue.descriptionJson, newContent: values.descriptionJson };
        field("description", issue.descriptionText, values.descriptionText);
      }
    }
    if (Object.keys(changes).length > 0) {
      const conditions = [eq(I.id, issue.id), eq(I.projectId, project.id), isNull(I.deletedAt)];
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
          "This issue changed while you were editing. Your text is still here — reload to see the other change, then save again.",
        );
      }
    }
    if (input.labelIds) {
      const next = [...new Set(input.labelIds)];
      const current = new Set(
        (await tx.select({ labelId: IL.labelId }).from(IL).where(eq(IL.issueId, issue.id))).map((row) => row.labelId),
      );
      const added = next.filter((id) => !current.has(id));
      const removed = [...current].filter((id) => !next.includes(id));
      if (added.length > 0) await tx.insert(IL).values(added.map((labelId) => ({ issueId: issue.id, labelId })));
      for (const labelId of removed) await tx.delete(IL).where(and(eq(IL.issueId, issue.id), eq(IL.labelId, labelId)));
      for (const labelId of added) events.push({ type: "label_added", payload: { labelId } });
      for (const labelId of removed) events.push({ type: "label_removed", payload: { labelId } });
    }
    for (const event of events) {
      await writeEvent(tx, issue.id, ctx.userId, event.type, event.payload);
      // Label events carry no field name.
      changedFields.push(event.type.startsWith("label_") ? "label" : String(event.payload.field));
    }
    return key;
  });
  const recipients: { userId: string; type: "assigned" | "status_changed" }[] = [];
  if (input.assigneeId && input.assigneeId !== issue.assigneeId && input.assigneeId !== ctx.userId) {
    recipients.push({ userId: input.assigneeId, type: "assigned" });
  }
  if (targetStatus && targetStatus.id !== issue.statusId) {
    const watchers = await db.select({ userId: IW.userId }).from(IW).where(eq(IW.issueId, issue.id));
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
        issueId: issue.id,
        payload: { key: formatIssueKey(project.key, issue.number), title: issue.title },
      }),
    ),
  );
  if (descriptionChange.value) {
    await notifyIssueMentions({
      actorId: ctx.userId,
      workspaceId,
      issueId: issue.id,
      projectId: issue.projectId,
      issueKey: formatIssueKey(project.key, issue.number),
      issueTitle: issue.title,
      oldContent: descriptionChange.value.oldContent,
      newContent: descriptionChange.value.newContent,
    });
  }
  const detail = await getByKey(ctx, workspaceId, updatedKey);
  const statusChanged = !!targetStatus && targetStatus.id !== issue.statusId;
  const assigned = input.assigneeId !== undefined && input.assigneeId !== issue.assigneeId && !!input.assigneeId;
  let rulesChanged = false;
  if (detail.updatedAt !== issue.updatedAt.toISOString()) {
    rulesChanged = await fireIssueUpdated(workspaceId, detail, { statusChanged, assigned }, ctx.userId);
  }
  // Separate check: a label or custom-field edit leaves the issue row untouched.
  rulesChanged = (await fireIssueFieldsChanged(workspaceId, detail, changedFields, ctx.userId)) || rulesChanged;
  // Rules may have adjusted the issue further; only then refetch.
  return rulesChanged ? getByKey(ctx, workspaceId, updatedKey) : detail;
}

export async function setStatus(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  status: string,
  options: { confirmBlocked?: boolean } = {},
): Promise<IssueDetail> {
  return update(ctx, workspaceId, key, { status, confirmBlocked: options.confirmBlocked });
}

export async function archive(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  /** Triage decline/merge only needs edit rights; ordinary deletes keep the stricter rule. */
  options: { action?: "issue:delete" | "issue:edit" } = {},
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, options.action ?? "issue:delete");
  const detail = await buildDetail(ctx, workspaceId, issue);
  const actor = await one(db.select({ name: U.name }).from(U).where(eq(U.id, ctx.userId)).limit(1));
  await db.transaction(async (tx) => {
    await tx
      .update(I)
      .set({ deletedAt: now() })
      .where(and(eq(I.id, issue.id), eq(I.projectId, project.id), isNull(I.deletedAt)));
    await writeEvent(tx, issue.id, ctx.userId, "field_changed", { field: "deleted", from: false, to: true });
  });
  const deleted: IssueEvent = {
    id: "deleted",
    actor: { id: ctx.userId, name: actor?.name ?? "Unknown" },
    type: "deleted",
    payload: {},
    createdAt: now().toISOString(),
  };
  return { ...detail, events: [deleted, ...detail.events] };
}

export async function toggleWatcher(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  await db.transaction(async (tx) => {
    const scope = and(eq(IW.issueId, issue.id), eq(IW.userId, ctx.userId));
    const [inserted] = await tx
      .insert(IW)
      .values({ issueId: issue.id, userId: ctx.userId, reason: "manual" })
      .onConflictDoNothing()
      .returning({ userId: IW.userId });
    if (!inserted) await tx.delete(IW).where(scope);
  });
  return getByKey(ctx, workspaceId, key);
}

/**
 * Subscribe or unsubscribe another user (F2). The caller needs issue:edit;
 * the target must be a workspace member who can view the project — on a
 * restricted project only listed members (or workspace owners) qualify, so
 * watching never leaks an issue to someone who cannot open it.
 */
export async function setWatcher(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  targetUserId: string,
  watching: boolean,
): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const [membership] = await db
    .select({ role: M.role })
    .from(M)
    .where(and(eq(M.workspaceId, workspaceId), eq(M.userId, targetUserId)))
    .limit(1);
  if (!membership) throw new ValidationError("Watcher must be a workspace member", { userId: "invalid" });
  if (membership.role !== "owner") {
    const [listed] = await db
      .select({ userId: PM.userId })
      .from(PM)
      .where(and(eq(PM.projectId, project.id), eq(PM.userId, targetUserId)))
      .limit(1);
    const [anyListed] = await db.select({ userId: PM.userId }).from(PM).where(eq(PM.projectId, project.id)).limit(1);
    if (anyListed && !listed) {
      throw new ValidationError("Watcher cannot view this project", { userId: "invalid" });
    }
  }
  await db.transaction(async (tx) => {
    if (watching) await tx.insert(IW).values({ issueId: issue.id, userId: targetUserId, reason: "manual" }).onConflictDoNothing();
    else await tx.delete(IW).where(and(eq(IW.issueId, issue.id), eq(IW.userId, targetUserId)));
  });
  return getByKey(ctx, workspaceId, key);
}

/**
 * Restore a soft-deleted (archived) issue from trash (A12a). Uses the same
 * permission as delete (owner, or the reporter for members) and loads the
 * row including deleted ones, scoped to its project like every other path.
 */
export async function restoreIssue(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const { projectKey, number } = splitKey(key);
  const project = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)))
    .limit(1)
    .then((rows) => rows[0]);
  if (!project) throw new NotFoundError("Project not found");
  const [issue] = await db
    .select({ id: I.id, reporterId: I.reporterId })
    .from(I)
    .where(and(eq(I.projectId, project.id), eq(I.number, number), isNotNull(I.deletedAt)))
    .limit(1);
  if (!issue) throw new NotFoundError("Issue not found");
  assertCan(ctx, "issue:delete", { workspaceId, projectId: project.id, ownerId: issue.reporterId });
  await db.transaction(async (tx) => {
    await tx.update(I).set({ deletedAt: null }).where(eq(I.id, issue.id));
    await writeEvent(tx, issue.id, ctx.userId, "field_changed", { field: "deleted", from: true, to: false });
  });
  return getByKey(ctx, workspaceId, key);
}

async function labelMutation(ctx: Ctx, workspaceId: string, key: string, labelId: string, add: boolean): Promise<IssueDetail> {
  const { issue, project } = await issueByKey(ctx, workspaceId, key, "issue:edit");
  const label = await one(
    db
      .select({ id: L.id })
      .from(L)
      .where(and(eq(L.id, labelId), eq(L.projectId, project.id)))
      .limit(1),
  );
  if (!label) throw new ValidationError("Label must belong to the issue's project", { labelId: "invalid" });
  const changed = await db.transaction(async (tx) => {
    const rows = add
      ? await tx.insert(IL).values({ issueId: issue.id, labelId }).onConflictDoNothing().returning({ id: IL.labelId })
      : await tx
          .delete(IL)
          .where(and(eq(IL.issueId, issue.id), eq(IL.labelId, labelId)))
          .returning({ id: IL.labelId });
    await writeEvent(tx, issue.id, ctx.userId, add ? "label_added" : "label_removed", { labelId });
    return rows.length > 0;
  });
  const detail = await getByKey(ctx, workspaceId, key);
  const rulesChanged = changed && (await fireIssueFieldsChanged(workspaceId, detail, ["label"], ctx.userId));
  return rulesChanged ? getByKey(ctx, workspaceId, key) : detail;
}

export async function addLabel(ctx: Ctx, workspaceId: string, key: string, labelId: string): Promise<IssueDetail> {
  return labelMutation(ctx, workspaceId, key, labelId, true);
}

export async function removeLabel(ctx: Ctx, workspaceId: string, key: string, labelId: string): Promise<IssueDetail> {
  return labelMutation(ctx, workspaceId, key, labelId, false);
}
