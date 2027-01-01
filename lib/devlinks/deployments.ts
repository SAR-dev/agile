import { and, eq, inArray, isNull, like, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketDevLinks as DL } from "@/db/schema/api";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import type { Deployment, DeploymentStatus } from "@/lib/integrations/normalize";
import type { IntegrationProvider } from "@/lib/integrations/providers";
import { now } from "@/lib/time";
import { formatTicketKey } from "@/lib/utils";
import { extractBranchKeys } from "./keys";
import { type DevLinkState, upsertDevLink } from "./service";

const STATES: Record<DeploymentStatus, DevLinkState> = {
  in_progress: "active",
  success: "success",
  failed: "failed",
  canceled: "closed",
};

export type AppliedDeployment = {
  linkedKeys: string[];
  removedKeys: string[];
  /** Keys the sender named that match no ticket here. */
  unknownKeys: string[];
};

/**
 * Tickets this deployment is directly connected to: by commit (a pushed
 * commit, a PR/MR head or its merge commit), by deployed branch, or because an
 * earlier status of the same deployment already linked them. Commits that only
 * ship as part of a larger release are not found.
 */
async function matchedKeys(workspaceId: string, provider: IntegrationProvider, deployment: Deployment): Promise<string[]> {
  const { sha, ref, branchId, externalId } = deployment;
  // Other tools know no provider or repository, so they match across all of them.
  const own = provider === "generic" ? undefined : eq(DL.provider, provider);
  const conditions: (SQL | undefined)[] = [and(eq(DL.kind, "deployment"), eq(DL.provider, provider), eq(DL.externalId, externalId))];
  if (sha) {
    // `sha` is validated hex, so it is safe as a LIKE prefix.
    const prefix = `${sha}%`;
    conditions.push(
      and(own, eq(DL.kind, "commit"), like(DL.externalId, prefix)),
      and(
        own,
        inArray(DL.kind, ["pr", "mr"]),
        or(
          sql`${DL.detail}->>'headSha' like ${prefix}`,
          sql`${DL.detail}->>'mergeSha' like ${prefix}`,
          sql`${DL.detail}->>'squashSha' like ${prefix}`,
        ),
      ),
    );
  }
  if (branchId) conditions.push(and(own, eq(DL.kind, "branch"), eq(DL.externalId, branchId)));
  else if (ref) conditions.push(and(own, eq(DL.kind, "branch"), sql`${DL.detail}->>'branch' = ${ref}`));

  const rows = await db
    .selectDistinct({ projectKey: P.key, number: I.number })
    .from(DL)
    .innerJoin(I, and(eq(I.id, DL.ticketId), isNull(I.deletedAt)))
    .innerJoin(P, eq(P.id, I.projectId))
    .where(
      and(
        eq(DL.workspaceId, workspaceId),
        // An unlinked PR must not pull its ticket in; an unlinked deployment is reported as removed by the upsert.
        or(isNull(DL.removedAt), eq(DL.kind, "deployment")),
        or(...conditions),
      ),
    );
  return rows.map((row) => formatTicketKey(row.projectKey, row.number));
}

/** Creates or updates the deployment link on every ticket the deployment matches. */
export async function applyDeployment(input: {
  workspaceId: string;
  provider: IntegrationProvider;
  deployment: Deployment;
  actorId: string;
}): Promise<AppliedDeployment> {
  const { workspaceId, provider, deployment, actorId } = input;
  const named = new Set(deployment.ticketKeys);
  const keys = new Set([...named, ...extractBranchKeys([deployment.ref]), ...(await matchedKeys(workspaceId, provider, deployment))]);
  const result: AppliedDeployment = { linkedKeys: [], removedKeys: [], unknownKeys: [] };
  for (const ticketKey of keys) {
    const saved = await upsertDevLink({
      workspaceId,
      provider,
      kind: "deployment",
      externalId: deployment.externalId,
      ticketKey,
      title: deployment.environment,
      url: deployment.url,
      state: STATES[deployment.status],
      detail: {
        environment: deployment.environment,
        sha: deployment.sha?.slice(0, 7),
        ref: deployment.ref ?? undefined,
        at: deployment.at ?? now().toISOString(),
      },
      observedAt: deployment.at,
      actorId,
    });
    // A version tag like `release-2024` looks like a key, so only named keys are reported as unknown.
    if (!saved) {
      if (named.has(ticketKey)) result.unknownKeys.push(ticketKey);
    } else if (saved.removed) result.removedKeys.push(ticketKey);
    else result.linkedKeys.push(ticketKey);
  }
  return result;
}
