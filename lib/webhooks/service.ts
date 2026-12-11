import { createHmac, randomBytes } from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { encryptSecret } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { validateWebhookUrl } from "./url-guard";

export { WEBHOOK_EVENTS, type WebhookEvent } from "./events";

import { WEBHOOK_EVENTS } from "./events";

export type SubscriptionView = {
  id: string;
  url: string;
  events: string[];
  createdBy: string;
  createdAt: string;
};

export type DeliveryView = {
  id: string;
  subscriptionId: string;
  event: string;
  status: string;
  attempts: number;
  lastStatusCode: number | null;
  lastError: string | null;
  createdAt: string;
};

type SubscriptionRow = typeof webhookSubscriptions.$inferSelect;

function toView(row: SubscriptionRow): SubscriptionView {
  return { id: row.id, url: row.url, events: row.events, createdBy: row.createdBy, createdAt: row.createdAt.toISOString() };
}

/** HMAC-SHA256 hex signature of a delivery body, sent as `X-Agile-Signature: sha256=…`. */
export function signPayload(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

function normalizeEvents(events: string[]): string[] {
  const cleaned = [...new Set(events.map((event) => event.trim()).filter(Boolean))];
  if (cleaned.length === 0) throw new ValidationError("A subscription needs at least one event", { events: "required" });
  for (const event of cleaned) {
    if (event !== "*" && !(WEBHOOK_EVENTS as readonly string[]).includes(event)) {
      throw new ValidationError(`Unknown webhook event: ${event}`, { events: "invalid" });
    }
  }
  return cleaned;
}

export async function createSubscription(
  ctx: Ctx,
  workspaceId: string,
  input: { url: string; events: string[] },
): Promise<SubscriptionView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const { url } = await validateWebhookUrl(input.url, env.AI_ALLOW_PRIVATE_NETWORK);
  const secret = randomBytes(32).toString("base64url");
  const [row] = await db
    .insert(webhookSubscriptions)
    .values({ workspaceId, url, events: normalizeEvents(input.events), secret: encryptSecret(secret), createdBy: ctx.userId })
    .returning();
  if (!row) throw new ValidationError("Subscription could not be created");
  return toView(row);
}

export async function listSubscriptions(ctx: Ctx, workspaceId: string): Promise<SubscriptionView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db
    .select()
    .from(webhookSubscriptions)
    .where(eq(webhookSubscriptions.workspaceId, workspaceId))
    .orderBy(asc(webhookSubscriptions.createdAt));
  return rows.map(toView);
}

export async function deleteSubscription(ctx: Ctx, workspaceId: string, subscriptionId: string): Promise<{ id: string }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [row] = await db
    .select({ id: webhookSubscriptions.id })
    .from(webhookSubscriptions)
    .where(and(eq(webhookSubscriptions.id, subscriptionId), eq(webhookSubscriptions.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Subscription not found");
  await db.delete(webhookSubscriptions).where(eq(webhookSubscriptions.id, row.id));
  return { id: row.id };
}

/** Recent deliveries across the workspace's subscriptions (owner settings view). */
export async function listDeliveries(ctx: Ctx, workspaceId: string, limit = 20): Promise<DeliveryView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db
    .select()
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.workspaceId, workspaceId))
    .orderBy(desc(webhookDeliveries.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows.map((row) => ({
    id: row.id,
    subscriptionId: row.subscriptionId,
    event: row.event,
    status: row.status,
    attempts: row.attempts,
    lastStatusCode: row.lastStatusCode,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
  }));
}
