import { applyCheckResult } from "@/lib/devlinks/checks";
import { applyDeployment } from "@/lib/devlinks/deployments";
import type { ReviewSummary } from "@/lib/devlinks/review";
import { closeBranchLinks, upsertDevLink } from "@/lib/devlinks/service";
import type { NormalizedDevLink, NormalizedEvent } from "./normalize";

export type StoredEvent = {
  linked: number;
  skipped: number;
  /** Ticket keys that matched nothing in this workspace. */
  unknownKeys: string[];
  /** The event without tickets whose link was removed by hand, ready for automations. */
  event: NormalizedEvent;
  /** Tickets whose PR/MR review summary this event changed. */
  reviewChanges: { ticketKey: string; review: ReviewSummary }[];
};

/**
 * Writes one normalized event. Database errors propagate on purpose: the
 * receiver must answer with a failure so the delivery can be sent again.
 * Writes are idempotent, so a retry after a partial save is safe.
 */
export async function storeEvent(input: { workspaceId: string; actorUserId: string; event: NormalizedEvent }): Promise<StoredEvent> {
  const { workspaceId, actorUserId, event } = input;
  const { provider, check } = event;
  const linked = new Set<string>();
  const removed = new Set<string>();
  const unknown = new Set<string>();
  let skipped = 0;
  const reviewChanges: StoredEvent["reviewChanges"] = [];

  const save = async (link: NormalizedDevLink, createOnly: boolean) => {
    const detail = createOnly ? { ...link.detail, checks: undefined } : link.detail;
    const result = await upsertDevLink({ workspaceId, provider, actorId: actorUserId, ...link, detail, createOnly });
    if (!result) {
      unknown.add(link.ticketKey);
      skipped += 1;
    } else if (result.removed) removed.add(link.ticketKey);
    else {
      linked.add(`${link.externalId} ${link.ticketKey}`);
      if (result.reviewChangedTo) reviewChanges.push({ ticketKey: link.ticketKey, review: result.reviewChangedTo });
    }
  };

  for (const link of event.devLinks) await save(link, check !== undefined);

  if (event.deletedBranch) {
    for (const key of await closeBranchLinks({ workspaceId, provider, externalId: event.deletedBranch, actorId: actorUserId })) {
      linked.add(`${event.deletedBranch} ${key}`);
    }
  }

  let matched: string[] = [];
  if (check) {
    const applied = await applyCheckResult({
      workspaceId,
      provider,
      check,
      externalIds: [...new Set(event.devLinks.map((link) => link.externalId))],
      actorId: actorUserId,
    });
    matched = applied.ticketKeys;
    for (const key of applied.removedKeys) removed.add(key);
  }

  if (event.deployment) {
    const applied = await applyDeployment({ workspaceId, provider, deployment: event.deployment, actorId: actorUserId });
    for (const key of applied.linkedKeys) linked.add(`${event.deployment.externalId} ${key}`);
    for (const key of applied.removedKeys) removed.add(key);
    for (const key of applied.unknownKeys) unknown.add(key);
    skipped += applied.unknownKeys.length;
  }

  const keep = (key: string) => !removed.has(key);
  return {
    linked: Math.max(linked.size, matched.length),
    skipped,
    unknownKeys: [...unknown],
    reviewChanges,
    event: {
      ...event,
      devLinks: event.devLinks.filter((link) => keep(link.ticketKey)),
      ticketKeys: [...new Set([...event.ticketKeys, ...matched])].filter(keep),
    },
  };
}
