import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { decryptSecret } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { chatBody, chatTargetFor } from "./chat-format";
import { type DeliveryView, signPayload } from "./service";
import { type ValidatedWebhookUrl, validateWebhookUrl } from "./url-guard";

export const MAX_ATTEMPTS = 5;

export type WebhookPost = (target: ValidatedWebhookUrl, body: string, headers: Record<string, string>) => Promise<{ status: number }>;

/**
 * Connects to the address validated by the URL guard, never re-resolving:
 * this closes the DNS-rebinding race between validation and connection
 * (same pattern as lib/ai/client.ts). Host header and TLS SNI use the hostname.
 */
const pinnedPost: WebhookPost = (target, body, headers) =>
  new Promise((resolve, reject) => {
    const endpoint = new URL(target.url);
    const transport = endpoint.protocol === "https:" ? httpsRequest : httpRequest;
    const request = transport(
      {
        hostname: target.hostname,
        port: endpoint.port || undefined,
        path: `${endpoint.pathname}${endpoint.search}`,
        method: "POST",
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), ...headers },
        lookup: (_hostname, options, callback) => {
          if (options.all) callback(null, [{ address: target.address, family: target.family }]);
          else callback(null, target.address, target.family);
        },
        timeout: 10_000,
      },
      (response) => {
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 64 * 1024) request.destroy(new Error("oversized response"));
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 0 }));
      },
    );
    request.on("timeout", () => request.destroy(new Error("webhook delivery timed out")));
    request.on("error", reject);
    request.end(body);
  });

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
 * redirects and re-validates (and pins) the target URL on every attempt.
 */
export async function deliverById(deliveryId: string, post: WebhookPost = pinnedPost): Promise<DeliveryView> {
  const [joined] = await db
    .select({ delivery: webhookDeliveries, url: webhookSubscriptions.url, secret: webhookSubscriptions.secret })
    .from(webhookDeliveries)
    .innerJoin(webhookSubscriptions, eq(webhookSubscriptions.id, webhookDeliveries.subscriptionId))
    .where(eq(webhookDeliveries.id, deliveryId))
    .limit(1);
  if (!joined) throw new NotFoundError("Delivery not found");
  const { delivery, url, secret } = joined;
  if (delivery.status === "delivered" || delivery.status === "failed") return toView(delivery);

  // Claim-before-send under a per-delivery advisory lock held across the
  // HTTP post: concurrent callers (sweep + worker) queue on the lock, then
  // re-read and observe the settled row instead of sending a second time.
  // (A read-then-CAS on attempts alone still races when the second read
  // lands after the first claim commits but before its post settles.)
  const lockClient = await db.$client.connect();
  try {
    await lockClient.query("select pg_advisory_lock(hashtextextended($1, 0))", [`webhook-delivery:${delivery.id}`]);
    const [fresh] = await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.id, delivery.id)).limit(1);
    if (!fresh) throw new NotFoundError("Delivery not found");
    if (fresh.status === "delivered" || fresh.status === "failed") return toView(fresh);
    await db
      .update(webhookDeliveries)
      .set({ attempts: fresh.attempts + 1 })
      .where(eq(webhookDeliveries.id, fresh.id));
    return await deliverLocked(fresh, url, secret, post);
  } finally {
    await lockClient
      .query("select pg_advisory_unlock(hashtextextended($1, 0))", [`webhook-delivery:${delivery.id}`])
      .catch(() => undefined);
    lockClient.release();
  }
}

type DeliveryRow = typeof webhookDeliveries.$inferSelect;

/** The send itself, called with the per-delivery advisory lock held and attempts already bumped. */
async function deliverLocked(delivery: DeliveryRow, url: string, secret: string, post: WebhookPost): Promise<DeliveryView> {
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

  let target: ValidatedWebhookUrl;
  try {
    target = await validateWebhookUrl(url, env.AI_ALLOW_PRIVATE_NETWORK);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Invalid webhook URL", null);
  }

  const chatTarget = chatTargetFor(url);
  const body = chatTarget
    ? chatBody(chatTarget, delivery.event, delivery.payload)
    : JSON.stringify({
        event: delivery.event,
        deliveryId: delivery.id,
        workspaceId: delivery.workspaceId,
        createdAt: delivery.createdAt.toISOString(),
        data: delivery.payload,
      });
  let response: { status: number };
  try {
    response = await post(target, body, {
      "x-agile-event": delivery.event,
      "x-agile-delivery": delivery.id,
      "x-agile-signature": `sha256=${signPayload(decryptSecret(secret), body)}`,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Fetch failed", null);
  }
  if (response.status >= 200 && response.status < 300) {
    return settle({ attempts, status: "delivered", lastStatusCode: response.status, lastError: null });
  }
  return fail(`HTTP ${response.status}`, response.status);
}

/**
 * Sweep pending deliveries oldest-first (serverless cron mode): the rows are
 * the queue, so no broker is needed between emit and attempt. Bounded per
 * run to stay inside function time limits; leftovers wait for the next tick.
 */
export async function deliverDueWebhooks(
  limit = 25,
  post: WebhookPost = pinnedPost,
): Promise<{ attempted: number; delivered: number; failed: number }> {
  // SKIP LOCKED keeps concurrent sweeps from picking the same rows; the
  // per-delivery advisory lock inside deliverById is the claim before sending.
  const due = await db
    .select({ id: webhookDeliveries.id })
    .from(webhookDeliveries)
    .where(eq(webhookDeliveries.status, "pending"))
    .orderBy(asc(webhookDeliveries.createdAt))
    .limit(limit)
    .for("update", { of: webhookDeliveries, skipLocked: true });
  let delivered = 0;
  let failed = 0;
  for (const row of due) {
    const view = await deliverById(row.id, post).catch(() => null);
    if (view?.status === "delivered") delivered += 1;
    else if (view?.status === "failed") failed += 1;
  }
  return { attempted: due.length, delivered, failed };
}
