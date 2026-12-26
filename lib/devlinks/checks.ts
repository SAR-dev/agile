import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketDevLinks as DL } from "@/db/schema/api";
import { projects as P } from "@/db/schema/projects";
import { tickets as I, ticketEvents } from "@/db/schema/tickets";
import type { CheckOutcome, CheckResult } from "@/lib/integrations/normalize";
import { now } from "@/lib/time";
import { formatTicketKey } from "@/lib/utils";

/** Any failure wins; "passed" needs at least one check that actually ran. */
function summarize(runs: Record<string, CheckOutcome>): "failed" | "passed" | "pending" {
  const outcomes = Object.values(runs);
  if (outcomes.includes("failed")) return "failed";
  return outcomes.includes("passed") ? "passed" : "pending";
}

export type AppliedCheck = {
  /** Tickets with a live link this result belongs to. */
  ticketKeys: string[];
  /** Tickets where that link was removed by hand; automations must leave them alone. */
  removedKeys: string[];
};

/**
 * Records one CI result on the commit links with that sha and on the PR/MR
 * links whose head it is (or that the provider named). Results for an older
 * head are ignored.
 */
export async function applyCheckResult(input: {
  workspaceId: string;
  provider: string;
  check: CheckResult;
  /** External ids of PRs/MRs the provider named for this result. */
  externalIds: string[];
  actorId: string;
}): Promise<AppliedCheck> {
  const { check } = input;
  const named = input.externalIds.length > 0 ? inArray(DL.externalId, input.externalIds) : undefined;
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ link: DL, projectKey: P.key, number: I.number })
      .from(DL)
      .innerJoin(I, and(eq(I.id, DL.ticketId), isNull(I.deletedAt)))
      .innerJoin(P, eq(P.id, I.projectId))
      .where(
        and(
          eq(DL.workspaceId, input.workspaceId),
          eq(DL.provider, input.provider),
          or(
            and(eq(DL.kind, "commit"), eq(DL.externalId, check.sha)),
            and(inArray(DL.kind, ["pr", "mr"]), or(sql`${DL.detail}->>'headSha' = ${check.sha}`, named)),
          ),
        ),
      )
      .orderBy(DL.id)
      .for("update", { of: DL });

    const ticketKeys = new Set<string>();
    const removedKeys = new Set<string>();
    for (const { link, projectKey, number } of rows) {
      const key = formatTicketKey(projectKey, number);
      if (link.removedAt) {
        removedKeys.add(key);
        continue;
      }
      const detail = link.detail ?? {};
      const isCommit = link.kind === "commit";
      const headSha = typeof detail.headSha === "string" ? detail.headSha : null;
      if (!isCommit && headSha && headSha !== check.sha && !check.syntheticSha) continue;
      ticketKeys.add(key);

      const checkRuns = { ...(detail.checkRuns as Record<string, CheckOutcome> | undefined), [check.name]: check.outcome };
      const checks = summarize(checkRuns);
      const state = !isCommit ? link.state : checks === "failed" ? "failed" : checks === "passed" ? "success" : "unknown";
      const stamp = now();
      await tx
        .update(DL)
        .set({
          state,
          detail: { ...detail, checks, checkRuns, ...(!isCommit && !headSha && !check.syntheticSha ? { headSha: check.sha } : {}) },
          lastSeenAt: stamp,
          updatedAt: stamp,
        })
        .where(eq(DL.id, link.id));
      // Timeline entries only when the overall result changes, not per check.
      if (checks !== (detail.checks ?? "pending")) {
        await tx.insert(ticketEvents).values({
          ticketId: link.ticketId,
          actorId: input.actorId,
          type: "dev_link_updated",
          payload: {
            provider: link.provider,
            kind: link.kind,
            externalId: link.externalId,
            title: link.title,
            fromState: link.state,
            toState: state,
            url: link.url,
          },
        });
      }
    }
    return { ticketKeys: [...ticketKeys], removedKeys: [...removedKeys].filter((key) => !ticketKeys.has(key)) };
  });
}
