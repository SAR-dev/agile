import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { decryptSecret } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { type DeliveryView, signPayload } from "./service";
import { validateWebhookUrl } from "./url-guard";

export const MAX_ATTEMPTS = 5;

export type WebhookFetch = (url: string, init: RequestInit) => Promise<{ status: number }>;

const defaultFetch: WebhookFetch = (url, init) => fetch(url, init);

function toView(row: typeof webhookDeliveries.$inferSelect): DeliveryView {
  return {
    id: row.id,
    subscriptionId: row.subscriptionId,
    event: row.event,
    status: row.status,
    attempts: row.attempts,
    lastStatusCode: row.lastStatusCode,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * One delivery attempt (the worker's `webhook.deliver` handler mirrors this
 * against pg). Increments the attempt ledger; 2xx marks delivered, otherwise
 * the row stays pending until MAX_ATTEMPTS and then fails. Never follows
 * redirects and re-validates the target URL on every attempt.
 */
export async function deliverById(deliveryId: string, fetchImpl: WebhookFetch = defaultFetch): Promise<DeliveryView> {
  const [joined] = await db
    .select({ delivery: webhookDeliveries, url: webhookSubscriptions.url, secret: webhookSubscriptions.secret })
    .from(webhookDeliveries)
    .innerJoin(webhookSubscriptions, eq(webhookSubscriptions.id, webhookDeliveries.subscriptionId))
    .where(eq(webhookDeliveries.id, deliveryId))
    .limit(1);
  if (!joined) throw new NotFoundError("Delivery not found");
  const { delivery, url, secret } = joined;
  if (delivery.status === "delivered" || delivery.status === "failed") return toView(delivery);

  const attempts = delivery.attempts + 1;
  const settle = async (patch: Partial<typeof webhookDeliveries.$inferInsert>) => {
    const [updated] = await db.update(webhookDeliveries).set(patch).where(eq(webhookDeliveries.id, delivery.id)).returning();
    return updated ? toView(updated) : toView(delivery);
  };
  const fail = (message: string, statusCode: number | null) =>
    settle({
      attempts,
      lastStatusCode: statusCode,
      lastError: message.slice(0, 500),
      status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
    });

  let target: string;
  try {
    target = await validateWebhookUrl(url, env.AI_ALLOW_PRIVATE_NETWORK);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Invalid webhook URL", null);
  }

  const body = JSON.stringify({
    event: delivery.event,
    deliveryId: delivery.id,
    workspaceId: delivery.workspaceId,
    createdAt: delivery.createdAt.toISOString(),
    data: delivery.payload,
  });
  let response: { status: number };
  try {
    response = await fetchImpl(target, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-agile-event": delivery.event,
        "x-agile-delivery": delivery.id,
        "x-agile-signature": `sha256=${signPayload(decryptSecret(secret), body)}`,
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Fetch failed", null);
  }
  if (response.status >= 200 && response.status < 300) {
    return settle({ attempts, status: "delivered", lastStatusCode: response.status, lastError: null });
  }
  return fail(`HTTP ${response.status}`, response.status);
}
