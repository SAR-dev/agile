import { runAutomations } from "@/lib/automations/engine";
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

export async function dispatchDevLinkTriggers(input: { workspaceId: string; actorUserId: string; event: NormalizedEvent }): Promise<void> {
  const trigger = ACTION_TO_TRIGGER[input.event.action];
  if (!trigger) return;
  const keys = [...new Set([...input.event.devLinks.map((link) => link.ticketKey), ...input.event.ticketKeys])];
  if (keys.length === 0) return;
  try {
    const ctx = await loadCtxForUser(input.actorUserId);
    if (!ctx.memberships.has(input.workspaceId)) {
      logger.error(
        { workspaceId: input.workspaceId },
        "integration endpoint creator is no longer a workspace member; skipping PR triggers",
      );
      return;
    }
    for (const key of keys) {
      const detail = await getByKey(ctx, input.workspaceId, key).catch(() => null);
      if (!detail) continue;
      await runAutomations(trigger, input.workspaceId, detail);
    }
  } catch (error) {
    logger.error({ err: error, workspaceId: input.workspaceId, trigger }, "PR automation dispatch failed");
  }
}
