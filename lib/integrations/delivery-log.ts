import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { integrationDeliveries as D, integrationEndpoints as IE, projectRepositories as PR } from "@/db/schema/api";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import type { DeliveryOutcome, IntegrationProvider } from "./providers";

export const DELIVERIES_KEPT = 20;

export type IntegrationDeliveryView = {
  id: string;
  endpointId: string;
  event: string | null;
  outcome: DeliveryOutcome;
  /** Ticket keys that matched nothing; never error text, which could carry payload data. */
  note: string | null;
  provider: IntegrationProvider;
  repoFullName: string | null;
  createdAt: string;
};

/**
 * The mapped repository a GitHub or GitLab payload came from, spelled as mapped.
 * Only mapped names are kept, which also bounds the rows that pruning spares.
 */
export async function mappedRepoName(workspaceId: string, payload: unknown): Promise<string | null> {
  const body = (payload ?? {}) as { repository?: { full_name?: unknown }; project?: { path_with_namespace?: unknown } };
  const name = body.repository?.full_name ?? body.project?.path_with_namespace;
  if (typeof name !== "string") return null;
  try {
    const [row] = await db
      .select({ repoFullName: PR.repoFullName })
      .from(PR)
      .where(and(eq(PR.workspaceId, workspaceId), sql`lower(${PR.repoFullName}) = lower(${name})`))
      .limit(1);
    return row?.repoFullName ?? null;
  } catch (error) {
    logger.error({ err: error, workspaceId }, "could not resolve the delivery's repository");
    return null;
  }
}

/** Records one signature-verified delivery. Never throws: logging must not fail a delivery. */
export async function recordDelivery(input: {
  endpointId: string;
  event: string | null;
  outcome: DeliveryOutcome;
  note?: string | null;
  repoFullName?: string | null;
}): Promise<void> {
  try {
    await db.insert(D).values({
      endpointId: input.endpointId,
      event: input.event?.slice(0, 80) ?? null,
      outcome: input.outcome,
      note: input.note?.slice(0, 200) ?? null,
      repoFullName: input.repoFullName ?? null,
    });
    await db.execute(sql`
      DELETE FROM ${D} WHERE ${D.endpointId} = ${input.endpointId} AND ${D.id} NOT IN (
        SELECT ${D.id} FROM ${D} WHERE ${D.endpointId} = ${input.endpointId}
        ORDER BY ${D.createdAt} DESC LIMIT ${DELIVERIES_KEPT}
      ) AND ${D.id} NOT IN (
        -- Repositories share an endpoint; a busy one must not erase another's last event.
        SELECT DISTINCT ON (${D.repoFullName}) ${D.id} FROM ${D}
        WHERE ${D.endpointId} = ${input.endpointId} AND ${D.repoFullName} IS NOT NULL
        ORDER BY ${D.repoFullName}, ${D.createdAt} DESC
      )`);
  } catch (error) {
    logger.error({ err: error, endpointId: input.endpointId }, "could not record integration delivery");
  }
}

/** The latest deliveries of every endpoint in a workspace, newest first (owners only). */
export async function listIntegrationDeliveries(ctx: Ctx, workspaceId: string): Promise<IntegrationDeliveryView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db
    .select({ delivery: D, provider: IE.provider })
    .from(D)
    .innerJoin(IE, and(eq(IE.id, D.endpointId), eq(IE.workspaceId, workspaceId)))
    .orderBy(desc(D.createdAt));
  return rows.map(({ delivery: row, provider }) => ({
    id: row.id,
    endpointId: row.endpointId,
    event: row.event,
    outcome: row.outcome as DeliveryOutcome,
    note: row.note,
    provider: provider as IntegrationProvider,
    repoFullName: row.repoFullName,
    createdAt: row.createdAt.toISOString(),
  }));
}
