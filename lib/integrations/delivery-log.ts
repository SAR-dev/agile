import { desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { integrationDeliveries as D, integrationEndpoints as IE } from "@/db/schema/api";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import type { DeliveryOutcome } from "./providers";

export const DELIVERIES_KEPT = 20;

export type IntegrationDeliveryView = {
  id: string;
  endpointId: string;
  event: string | null;
  outcome: DeliveryOutcome;
  /** Ticket keys that matched nothing; never error text, which could carry payload data. */
  note: string | null;
  createdAt: string;
};

/** Records one signature-verified delivery. Never throws: logging must not fail a delivery. */
export async function recordDelivery(input: {
  endpointId: string;
  event: string | null;
  outcome: DeliveryOutcome;
  note?: string | null;
}): Promise<void> {
  try {
    await db.insert(D).values({
      endpointId: input.endpointId,
      event: input.event?.slice(0, 80) ?? null,
      outcome: input.outcome,
      note: input.note?.slice(0, 200) ?? null,
    });
    await db.execute(sql`
      DELETE FROM ${D} WHERE ${D.endpointId} = ${input.endpointId} AND ${D.id} NOT IN (
        SELECT ${D.id} FROM ${D} WHERE ${D.endpointId} = ${input.endpointId}
        ORDER BY ${D.createdAt} DESC LIMIT ${DELIVERIES_KEPT}
      )`);
  } catch (error) {
    logger.error({ err: error, endpointId: input.endpointId }, "could not record integration delivery");
  }
}

/** The latest deliveries of every endpoint in a workspace, newest first (owners only). */
export async function listIntegrationDeliveries(ctx: Ctx, workspaceId: string): Promise<IntegrationDeliveryView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db
    .select()
    .from(D)
    .where(inArray(D.endpointId, db.select({ id: IE.id }).from(IE).where(eq(IE.workspaceId, workspaceId))))
    .orderBy(desc(D.createdAt));
  return rows.map((row) => ({
    id: row.id,
    endpointId: row.endpointId,
    event: row.event,
    outcome: row.outcome as DeliveryOutcome,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  }));
}
