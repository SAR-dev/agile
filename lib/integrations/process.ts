import { applyCheckResult } from "@/lib/devlinks/checks";
import { upsertDevLink } from "@/lib/devlinks/service";
import type { NormalizedDevLink, NormalizedEvent } from "./normalize";

export type StoredEvent = {
  linked: number;
  skipped: number;
  /** Ticket keys that matched nothing in this workspace. */
  unknownKeys: string[];
  /** The event without tickets whose link was removed by hand, ready for automations. */
  event: NormalizedEvent;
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

  const save = async (link: NormalizedDevLink, createOnly: boolean) => {
    const detail = createOnly ? { ...link.detail, checks: undefined } : link.detail;
    const result = await upsertDevLink({ workspaceId, provider, actorId: actorUserId, ...link, detail, createOnly });
    if (!result) {
      unknown.add(link.ticketKey);
      skipped += 1;
    } else if (result.removed) removed.add(link.ticketKey);
    else linked.add(`${link.externalId} ${link.ticketKey}`);
  };

  for (const link of event.devLinks) await save(link, check !== undefined);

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

  const keep = (key: string) => !removed.has(key);
  return {
    linked: Math.max(linked.size, matched.length),
    skipped,
    unknownKeys: [...unknown],
    event: {
      ...event,
      devLinks: event.devLinks.filter((link) => keep(link.ticketKey)),
      ticketKeys: [...new Set([...event.ticketKeys, ...matched])].filter(keep),
    },
  };
}
