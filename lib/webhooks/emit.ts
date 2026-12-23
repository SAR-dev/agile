import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { env } from "@/lib/env";
import { sendJob } from "@/lib/jobs/boss";
import { logger } from "@/lib/logger";

/** Queues one delivery attempt on the worker (bounded retries with backoff). */
export async function enqueueDelivery(deliveryId: string): Promise<void> {
  // Sweep mode: the pending row is picked up by the /api/jobs/webhook-deliveries cron.
  if (env.JOB_DISPATCH === "sweep") return;
  try {
    await sendJob("webhook.deliver", { deliveryId }, { retryLimit: 4, retryDelay: 30, retryBackoff: true, expireInSeconds: 60 });
  } catch (error) {
    logger.error({ err: error, deliveryId }, "could not queue webhook delivery");
  }
}

/** Records one delivery for one subscription and queues it. */
export async function queueDelivery(
  subscriptionId: string,
  workspaceId: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const [row] = await db
    .insert(webhookDeliveries)
    .values({ subscriptionId, workspaceId, event, payload, status: "pending" })
    .returning({ id: webhookDeliveries.id });
  if (row) await enqueueDelivery(row.id);
}

/**
 * Records a webhook event for every matching subscription and queues its
 * delivery. Called from the service layer after the originating transaction
 * commits; never throws into the caller's flow.
 */
export async function emitWebhookEvent(workspaceId: string, event: string, payload: Record<string, unknown>): Promise<void> {
  try {
    const subscriptions = await db
      .select({ id: webhookSubscriptions.id, events: webhookSubscriptions.events })
      .from(webhookSubscriptions)
      .where(eq(webhookSubscriptions.workspaceId, workspaceId));
    const matching = subscriptions.filter((sub) => sub.events.includes("*") || sub.events.includes(event));
    for (const sub of matching) await queueDelivery(sub.id, workspaceId, event, payload);
  } catch (error) {
    logger.error({ err: error, workspaceId, event }, "webhook emit failed");
  }
}
