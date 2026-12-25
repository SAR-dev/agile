import { and, asc, eq, gt, ne, sql } from "drizzle-orm";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { rankBetween } from "@/lib/rank";
import type { Tx } from "./types";

/**
 * Serializes parent and type changes within a project, so two transactions cannot
 * each pass validation and together build a cycle or an invalid hierarchy. The
 * `tickets_validate_parent` trigger takes the same lock. Take it before any
 * other lock in the transaction.
 */
export async function lockProjectHierarchy(tx: Tx, projectId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ticket-hierarchy:${projectId}`}))`);
}

/** The project row lock that serializes rank allocation (creating a ticket takes it when numbering). */
export async function lockProjectRanks(tx: Tx, projectId: string): Promise<void> {
  await tx.select({ id: P.id }).from(P).where(eq(P.id, projectId)).for("no key update");
}

/**
 * `rank` if no other ticket in the project holds it (deleted ones included),
 * otherwise a new rank just above it. Call under {@link lockProjectRanks}.
 */
export async function unusedRank(tx: Tx, projectId: string, ticketId: string, rank: string): Promise<string> {
  const others = and(eq(I.projectId, projectId), ne(I.id, ticketId));
  const [taken] = await tx
    .select({ id: I.id })
    .from(I)
    .where(and(others, eq(I.rank, rank)))
    .limit(1);
  if (!taken) return rank;
  const [next] = await tx
    .select({ rank: I.rank })
    .from(I)
    .where(and(others, gt(I.rank, rank)))
    .orderBy(asc(I.rank))
    .limit(1);
  return rankBetween(rank, next?.rank ?? null);
}
