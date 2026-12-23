import type { IssueDetail } from "@/lib/issues/types";
import { logger } from "@/lib/logger";
import { emitWebhookEvent } from "@/lib/webhooks/emit";

/**
 * Post-commit emission points shared by services (roadmap Phase 8): one call
 * fires the webhook event and evaluates matching automation rules. The
 * engine is imported lazily to avoid a module cycle (it writes through the
 * same issue/comment services that fire triggers).
 */

function issuePayload(detail: IssueDetail): Record<string, unknown> {
  return {
    key: detail.key,
    projectKey: detail.projectKey,
    number: detail.number,
    title: detail.title,
    type: detail.type,
    status: detail.status,
    statusName: detail.statusName,
    category: detail.category,
    priority: detail.priority,
    assigneeId: detail.assignee?.id ?? null,
    sprintId: detail.sprintId,
    releaseId: detail.releaseId,
    componentId: detail.componentId,
    dueDate: detail.dueDate,
    customFields: detail.customFields,
  };
}

type RuleEvent = { actorId?: string; changedFields?: string[]; commentAuthor?: string; commentText?: string };

async function runRules(trigger: string, workspaceId: string, detail: IssueDetail, event?: RuleEvent): Promise<boolean> {
  try {
    const { runAutomations } = await import("./engine");
    return await runAutomations(trigger, workspaceId, detail, event);
  } catch (error) {
    logger.error({ err: error, workspaceId, trigger }, "automation trigger failed");
    return false;
  }
}

/** Returns true when automation actions changed the issue (callers refetch then). */
export async function fireIssueCreated(workspaceId: string, detail: IssueDetail, actorId: string): Promise<boolean> {
  await emitWebhookEvent(workspaceId, "issue.created", issuePayload(detail));
  return runRules("issue.created", workspaceId, detail, { actorId });
}

export async function fireIssueUpdated(
  workspaceId: string,
  detail: IssueDetail,
  flags: { statusChanged: boolean; assigned: boolean },
  actorId: string,
): Promise<boolean> {
  const payload = issuePayload(detail);
  await emitWebhookEvent(workspaceId, "issue.updated", payload);
  let changed = false;
  if (flags.statusChanged) {
    await emitWebhookEvent(workspaceId, "issue.status_changed", payload);
    changed = (await runRules("issue.status_changed", workspaceId, detail, { actorId })) || changed;
  }
  if (flags.assigned) changed = (await runRules("issue.assigned", workspaceId, detail, { actorId })) || changed;
  return changed;
}

/** Rules only: the `issue.updated` webhook is already sent by {@link fireIssueUpdated}. */
export async function fireIssueFieldsChanged(
  workspaceId: string,
  detail: IssueDetail,
  changedFields: string[],
  actorId: string,
): Promise<boolean> {
  // Status has its own trigger and rank only orders cards.
  const watched = [...new Set(changedFields)].filter((field) => field !== "status" && field !== "rank");
  if (watched.length === 0) return false;
  return runRules("issue.field_changed", workspaceId, detail, { changedFields: watched, actorId });
}

export async function fireIssueLinked(workspaceId: string, detail: IssueDetail, actorId: string): Promise<boolean> {
  return runRules("issue.linked", workspaceId, detail, { actorId });
}

/** `loadDetail` is only called when a rule is waiting for comments. */
export async function fireCommentAdded(
  workspaceId: string,
  payload: { issueKey: string; commentId: string; authorId: string },
  comment: { text: string; loadDetail: () => Promise<IssueDetail> },
): Promise<void> {
  await emitWebhookEvent(workspaceId, "comment.added", payload);
  try {
    const { hasRules } = await import("./engine");
    if (!(await hasRules(workspaceId, "comment.added"))) return;
    await runRules("comment.added", workspaceId, await comment.loadDetail(), {
      actorId: payload.authorId,
      commentAuthor: payload.authorId,
      commentText: comment.text,
    });
  } catch (error) {
    // The comment is already saved; automation must not turn that into an error.
    logger.error({ err: error, workspaceId, trigger: "comment.added" }, "automation trigger failed");
  }
}

export async function fireSprintCompleted(workspaceId: string, payload: Record<string, unknown>): Promise<void> {
  await emitWebhookEvent(workspaceId, "sprint.completed", payload);
}

export async function firePagePublished(workspaceId: string, payload: Record<string, unknown>): Promise<void> {
  await emitWebhookEvent(workspaceId, "page.published", payload);
}
