import { and, eq, isNull, sql } from "drizzle-orm";
import type { db } from "@/db/index";
import { sprintIssueHistory as H } from "@/db/schema/sprints";
import { now } from "@/lib/time";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** An issue entering a sprint opens a history row; leaving closes it. */
export async function recordSprintJoin(tx: Tx, sprintId: string, issueId: string, estimate: string | null): Promise<void> {
  // Serialize per issue: concurrent moves must not leave two open rows
  // (the partial unique index on issue_id is the backstop).
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sprint-history:${issueId}`}))`);
  await tx
    .update(H)
    .set({ removedAt: now() })
    .where(and(eq(H.issueId, issueId), isNull(H.removedAt)));
  await tx.insert(H).values({ sprintId, issueId, addedAt: now(), estimateAtAdd: estimate });
}

export async function recordSprintLeave(tx: Tx, issueId: string): Promise<void> {
  await tx
    .update(H)
    .set({ removedAt: now() })
    .where(and(eq(H.issueId, issueId), isNull(H.removedAt)));
}
