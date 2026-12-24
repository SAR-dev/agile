import { logger } from "@/lib/logger";
import type { TicketDetail } from "@/lib/tickets/types";
import { emitWebhookEvent } from "@/lib/webhooks/emit";

/**
 * Post-commit emission points shared by services (roadmap Phase 8): one call
 * fires the webhook event and evaluates matching automation rules. The
 * engine is imported lazily to avoid a module cycle (it writes through the
 * same ticket/comment services that fire triggers).
 */

function ticketPayload(detail: TicketDetail): Record<string, unknown> {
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

async function runRules(trigger: string, workspaceId: string, detail: TicketDetail, event?: RuleEvent): Promise<boolean> {
  try {
    const { runAutomations } = await import("./engine");
    return await runAutomations(trigger, workspaceId, detail, event);
  } catch (error) {
    logger.error({ err: error, workspaceId, trigger }, "automation trigger failed");
    return false;
  }
}

/** Returns true when automation actions changed the ticket (callers refetch then). */
export async function fireTicketCreated(workspaceId: string, detail: TicketDetail, actorId: string): Promise<boolean> {
  await emitWebhookEvent(workspaceId, "ticket.created", ticketPayload(detail));
  return runRules("ticket.created", workspaceId, detail, { actorId });
}

export async function fireTicketUpdated(
  workspaceId: string,
  detail: TicketDetail,
  flags: { statusChanged: boolean; assigned: boolean },
  actorId: string,
): Promise<boolean> {
  const payload = ticketPayload(detail);
  await emitWebhookEvent(workspaceId, "ticket.updated", payload);
  let changed = false;
  if (flags.statusChanged) {
    await emitWebhookEvent(workspaceId, "ticket.status_changed", payload);
    changed = (await runRules("ticket.status_changed", workspaceId, detail, { actorId })) || changed;
  }
  if (flags.assigned) changed = (await runRules("ticket.assigned", workspaceId, detail, { actorId })) || changed;
  return changed;
}

/** Rules only: the `ticket.updated` webhook is already sent by {@link fireTicketUpdated}. */
export async function fireTicketFieldsChanged(
  workspaceId: string,
  detail: TicketDetail,
  changedFields: string[],
  actorId: string,
): Promise<boolean> {
  // Status has its own trigger and rank only orders cards.
  const watched = [...new Set(changedFields)].filter((field) => field !== "status" && field !== "rank");
  if (watched.length === 0) return false;
  return runRules("ticket.field_changed", workspaceId, detail, { changedFields: watched, actorId });
}

export async function fireTicketLinked(workspaceId: string, detail: TicketDetail, actorId: string): Promise<boolean> {
  return runRules("ticket.linked", workspaceId, detail, { actorId });
}

/** `loadDetail` is only called when a rule is waiting for comments. */
export async function fireCommentAdded(
  workspaceId: string,
  payload: { ticketKey: string; commentId: string; authorId: string },
  comment: { text: string; loadDetail: () => Promise<TicketDetail> },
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
