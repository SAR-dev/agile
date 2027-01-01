import { runAutomations } from "@/lib/automations/engine";
import type { AutomationTrigger } from "@/lib/automations/evaluate";
import type { ReviewSummary } from "@/lib/devlinks/review";
import { countOpenPullRequests } from "@/lib/devlinks/service";
import { logger } from "@/lib/logger";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { getByKey } from "@/lib/tickets/read-model";
import type { NormalizedEvent } from "./normalize";

/**
 * PR automation triggers (G6): maps a normalized dev event to engine
 * triggers and runs them against each affected ticket, as the endpoint
 * creator. Rule actions execute under the engine's depth guard and land in
 * the A11b run log; dispatch failures log and never fail the delivery.
 */
const ACTION_TO_TRIGGER: Record<string, string> = {
  opened: "pr.opened",
  ready: "pr.ready",
  merged: "pr.merged",
  closed: "pr.closed",
  checks_failed: "pr.checks_failed",
};

const REVIEW_TRIGGERS: Record<ReviewSummary, AutomationTrigger> = {
  review_requested: "pr.review_requested",
  changes_requested: "pr.changes_requested",
  approved: "pr.approved",
};

export async function dispatchDevLinkTriggers(input: {
  workspaceId: string;
  actorUserId: string;
  event: NormalizedEvent;
  reviewChanges?: { ticketKey: string; review: ReviewSummary }[];
}): Promise<void> {
  const firing: { trigger: string; key: string }[] = [];
  const actionTrigger = ACTION_TO_TRIGGER[input.event.action];
  if (actionTrigger) {
    const keys = new Set([...input.event.devLinks.map((link) => link.ticketKey), ...input.event.ticketKeys]);
    for (const key of keys) firing.push({ trigger: actionTrigger, key });
  }
  for (const change of input.reviewChanges ?? []) firing.push({ trigger: REVIEW_TRIGGERS[change.review], key: change.ticketKey });
  if (firing.length === 0) return;
  try {
    const ctx = await loadCtxForUser(input.actorUserId);
    if (!ctx.memberships.has(input.workspaceId)) {
      logger.error(
        { workspaceId: input.workspaceId },
        "integration endpoint creator is no longer a workspace member; skipping PR triggers",
      );
      return;
    }
    for (const { trigger, key } of firing) {
      const detail = await getByKey(ctx, input.workspaceId, key).catch(() => null);
      if (!detail) continue;
      await runAutomations(trigger as AutomationTrigger, input.workspaceId, detail, {
        openPullRequests: await countOpenPullRequests(detail.id),
        prDraft: input.event.devLinks.some((link) => link.ticketKey === key && link.state === "draft"),
      });
    }
  } catch (error) {
    logger.error({ err: error, workspaceId: input.workspaceId }, "PR automation dispatch failed");
  }
}
