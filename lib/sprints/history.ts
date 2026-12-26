import { and, eq, isNull, sql } from "drizzle-orm";
import type { db } from "@/db/index";
import { sprintTicketHistory as H } from "@/db/schema/sprints";
import { now } from "@/lib/time";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Serialize per ticket: concurrent moves must not leave two open rows. Several
 * tickets are locked in id order, so bulk writers cannot deadlock each other.
 */
export async function lockSprintHistory(tx: Tx, ticketIds: string[]): Promise<void> {
  // One statement, sorted by key: deadlock-free even when several bulk writers
  // lock overlapping sets of tickets in different orders.
  const keys = [...new Set(ticketIds)].sort().map((ticketId) => `sprint-history:${ticketId}`);
  if (keys.length === 0) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(key)) from unnest(${sql.param(keys)}::text[]) as key order by key`);
}

/** An ticket entering a sprint opens a history row; leaving closes it. */
export async function recordSprintJoin(tx: Tx, sprintId: string, ticketId: string, estimate: string | null): Promise<void> {
  // The partial unique index on ticket_id is the backstop.
  await lockSprintHistory(tx, [ticketId]);
  await tx
    .update(H)
    .set({ removedAt: now() })
    .where(and(eq(H.ticketId, ticketId), isNull(H.removedAt)));
  await tx.insert(H).values({ sprintId, ticketId, addedAt: now(), estimateAtAdd: estimate });
}

export async function recordSprintLeave(tx: Tx, ticketId: string): Promise<void> {
  await lockSprintHistory(tx, [ticketId]);
  await tx
    .update(H)
    .set({ removedAt: now() })
    .where(and(eq(H.ticketId, ticketId), isNull(H.removedAt)));
}
