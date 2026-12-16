import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I, issueWatchers as IW } from "@/db/schema/issues";
import { sprints as S } from "@/db/schema/sprints";
import { one } from "@/lib/db/one";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "./create";
import { linkIssue } from "./links";
import { getByKey } from "./read-model";
import type { IssueDetail } from "./types";

/**
 * Clone an issue (A12a): copies fields, labels, custom values, description and
 * watchers through the normal create path (so validation, numbering, sprint
 * history and created automations all behave as for a fresh issue). Status
 * resets to the default, comments/attachments/subtasks are not copied, the
 * checklist is copied with its done states, and
 * the clone is linked "relates to" the source.
 */
export async function cloneIssue(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const source = await getByKey(ctx, workspaceId, key);

  // Keep the parent only while it still exists (a deleted parent cannot take new children).
  let parentId: string | null = null;
  if (source.parentId) {
    const parent = await one(
      db
        .select({ id: I.id })
        .from(I)
        .where(and(eq(I.id, source.parentId), isNull(I.deletedAt))),
    );
    parentId = parent?.id ?? null;
  }

  // A completed sprint is history, not a destination for a fresh issue.
  let sprintId: string | null | undefined;
  if (source.sprintId) {
    const [sprint] = await db.select({ state: S.state }).from(S).where(eq(S.id, source.sprintId)).limit(1);
    sprintId = sprint && sprint.state !== "completed" ? source.sprintId : undefined;
  }

  const created = await create(ctx, workspaceId, {
    projectKey: source.projectKey,
    title: source.title,
    type: source.type,
    priority: source.priority,
    description: source.description,
    descriptionJson: source.descriptionJson,
    assigneeId: source.assignee?.id ?? null,
    ...(sprintId !== undefined ? { sprintId } : {}),
    parentId,
    releaseId: source.releaseId,
    componentId: source.componentId,
    labelIds: source.labels.map((label) => label.id),
    ...(source.points !== null ? { estimate: source.points } : {}),
    startDate: source.startDate,
    dueDate: source.dueDate,
    customFields: source.customFields,
    watcherIds: source.watchers.map((watcher) => watcher.id),
    // Checklist copies with its done states (B11), in source order.
    checklist: source.checklist.map((item) => ({ label: item.label, done: item.done })),
  });

  // Preserve why each watcher watches (F5), but reporter/assignee describe the
  // *source* issue: on the clone the cloner is the reporter and create() already
  // attributed assignee/reporter correctly, so only copy reasons that stay true
  // (mentioned/commenter/manual) and leave everyone else's attribution alone.
  for (const watcher of source.watchers) {
    if (watcher.id === ctx.userId || watcher.id === created.assignee?.id) continue;
    const reason = watcher.reason === "reporter" || watcher.reason === "assignee" ? "manual" : watcher.reason;
    await db
      .update(IW)
      .set({ reason })
      .where(and(eq(IW.issueId, created.id), eq(IW.userId, watcher.id)));
  }

  try {
    return await linkIssue(ctx, workspaceId, created.key, key, "relates to");
  } catch (error) {
    // The clone itself succeeded; a failed backlink must not fail the request.
    logger.error({ err: error, key, cloneKey: created.key }, "clone link failed");
    return created;
  }
}
