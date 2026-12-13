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

async function runRules(trigger: string, workspaceId: string, detail: IssueDetail): Promise<boolean> {
  try {
    const { runAutomations } = await import("./engine");
    return await runAutomations(trigger, workspaceId, detail);
  } catch (error) {
    logger.error({ err: error, workspaceId, trigger }, "automation trigger failed");
    return false;
  }
}

/** Returns true when automation actions changed the issue (callers refetch then). */
export async function fireIssueCreated(workspaceId: string, detail: IssueDetail): Promise<boolean> {
  await emitWebhookEvent(workspaceId, "issue.created", issuePayload(detail));
  return runRules("issue.created", workspaceId, detail);
}

export async function fireIssueUpdated(
  workspaceId: string,
  detail: IssueDetail,
  flags: { statusChanged: boolean; assigned: boolean },
): Promise<boolean> {
  const payload = issuePayload(detail);
  await emitWebhookEvent(workspaceId, "issue.updated", payload);
  let changed = false;
  if (flags.statusChanged) {
    await emitWebhookEvent(workspaceId, "issue.status_changed", payload);
    changed = (await runRules("issue.status_changed", workspaceId, detail)) || changed;
  }
  if (flags.assigned) changed = (await runRules("issue.assigned", workspaceId, detail)) || changed;
  return changed;
}

export async function fireCommentAdded(
  workspaceId: string,
  payload: { issueKey: string; commentId: string; authorId: string },
): Promise<void> {
  await emitWebhookEvent(workspaceId, "comment.added", payload);
}

export async function fireSprintCompleted(workspaceId: string, payload: Record<string, unknown>): Promise<void> {
  await emitWebhookEvent(workspaceId, "sprint.completed", payload);
}

export async function firePagePublished(workspaceId: string, payload: Record<string, unknown>): Promise<void> {
  await emitWebhookEvent(workspaceId, "page.published", payload);
}
