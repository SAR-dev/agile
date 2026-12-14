import { randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { integrationEndpoints as IE } from "@/db/schema/api";
import { decryptSecret, encryptSecret } from "@/lib/auth/crypto";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { INTEGRATION_PROVIDERS, type IntegrationProvider } from "./providers";

/**
 * Inbound integration endpoints (G2): workspace-owned webhook receivers.
 * Secrets are generated server-side, stored encrypted (same box as outbound
 * signing secrets), shown once at creation/rotation, and verified by the
 * receiver route against the raw body. Management is workspace owners only
 * (`workspace:manage`), mirroring outbound subscriptions.
 */
export type IntegrationEndpointView = {
  id: string;
  provider: IntegrationProvider;
  name: string;
  enabled: boolean;
  lastReceivedAt: string | null;
  createdAt: string;
};

export type CreatedEndpoint = IntegrationEndpointView & { secret: string };

type EndpointRow = typeof IE.$inferSelect;

function toView(row: Pick<EndpointRow, "id" | "provider" | "name" | "enabled" | "lastReceivedAt" | "createdAt">): IntegrationEndpointView {
  return {
    id: row.id,
    provider: row.provider as IntegrationProvider,
    name: row.name,
    enabled: row.enabled,
    lastReceivedAt: row.lastReceivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function newSecret(): string {
  return randomBytes(32).toString("hex");
}

export async function createIntegrationEndpoint(
  ctx: Ctx,
  workspaceId: string,
  input: { provider: IntegrationProvider; name: string },
): Promise<CreatedEndpoint> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  if (!(INTEGRATION_PROVIDERS as readonly string[]).includes(input.provider)) {
    throw new ValidationError("Unknown provider", { provider: "invalid" });
  }
  const name = input.name.trim();
  if (!name || name.length > 80) throw new ValidationError("Endpoint name must be 1–80 characters", { name: "invalid" });
  const secret = newSecret();
  const [row] = await db
    .insert(IE)
    .values({ workspaceId, provider: input.provider, name, secret: encryptSecret(secret), createdBy: ctx.userId })
    .returning();
  if (!row) throw new ValidationError("Endpoint could not be created");
  return { ...toView(row), secret };
}

export async function listIntegrationEndpoints(ctx: Ctx, workspaceId: string): Promise<IntegrationEndpointView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  // Never load the encrypted secret column for a list that cannot show it.
  const rows = await db
    .select({
      id: IE.id,
      provider: IE.provider,
      name: IE.name,
      enabled: IE.enabled,
      lastReceivedAt: IE.lastReceivedAt,
      createdAt: IE.createdAt,
    })
    .from(IE)
    .where(eq(IE.workspaceId, workspaceId))
    .orderBy(asc(IE.createdAt));
  return rows.map(toView);
}

async function scopedEndpoint(workspaceId: string, endpointId: string): Promise<EndpointRow> {
  const row = await one(
    db
      .select()
      .from(IE)
      .where(and(eq(IE.id, endpointId), eq(IE.workspaceId, workspaceId)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Endpoint not found");
  return row;
}

export async function setIntegrationEndpointEnabled(
  ctx: Ctx,
  workspaceId: string,
  endpointId: string,
  enabled: boolean,
): Promise<IntegrationEndpointView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedEndpoint(workspaceId, endpointId);
  const [updated] = await db.update(IE).set({ enabled, updatedAt: now() }).where(eq(IE.id, row.id)).returning();
  if (!updated) throw new NotFoundError("Endpoint not found");
  return toView(updated);
}

export async function rotateIntegrationEndpointSecret(ctx: Ctx, workspaceId: string, endpointId: string): Promise<CreatedEndpoint> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedEndpoint(workspaceId, endpointId);
  const secret = newSecret();
  const [updated] = await db
    .update(IE)
    .set({ secret: encryptSecret(secret), updatedAt: now() })
    .where(eq(IE.id, row.id))
    .returning();
  if (!updated) throw new NotFoundError("Endpoint not found");
  return { ...toView(updated), secret };
}

export async function deleteIntegrationEndpoint(ctx: Ctx, workspaceId: string, endpointId: string): Promise<{ id: string }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedEndpoint(workspaceId, endpointId);
  await db.delete(IE).where(eq(IE.id, row.id));
  return { id: row.id };
}

/**
 * Enabled endpoints of one provider (receiver-side; no ctx — the signature
 * is the credential). Ordered by id so verification is deterministic when
 * several endpoints exist (the receiver rejects ambiguous matches).
 */
export async function enabledEndpointsForProvider(provider: IntegrationProvider) {
  return db
    .select()
    .from(IE)
    .where(and(eq(IE.provider, provider), eq(IE.enabled, true)))
    .orderBy(asc(IE.id));
}

export function decryptedEndpointSecret(row: EndpointRow): string {
  return decryptSecret(row.secret);
}

export async function touchIntegrationEndpoint(endpointId: string): Promise<void> {
  await db.update(IE).set({ lastReceivedAt: now(), updatedAt: now() }).where(eq(IE.id, endpointId));
}
