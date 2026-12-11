"use server";

import type { ActionResult } from "@/lib/action-result";
import { createSubscriptionSchema, subscriptionTargetSchema } from "@/lib/webhooks/schemas";
import {
  type CreatedSubscription,
  createSubscription,
  type DeliveryView,
  deleteSubscription,
  pingSubscription,
  retryDelivery,
  rotateSubscriptionSecret,
} from "@/lib/webhooks/service";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function createSubscriptionAction(input: unknown): Promise<ActionResult<CreatedSubscription>> {
  return runAction(async () => {
    const data = createSubscriptionSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created = await createSubscription(ctx, workspace.id, data);
    refreshWorkspacePages();
    return created;
  });
}

/** Rotate returns the new secret exactly once (show-once); it is never listed again. */
export async function rotateSubscriptionSecretAction(input: unknown): Promise<ActionResult<CreatedSubscription>> {
  return runAction(async () => {
    const data = subscriptionTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return rotateSubscriptionSecret(ctx, workspace.id, data.id);
  });
}

export async function pingSubscriptionAction(input: unknown): Promise<ActionResult<DeliveryView>> {
  return runAction(async () => {
    const data = subscriptionTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return pingSubscription(ctx, workspace.id, data.id);
  });
}

/** Manual retry: `id` is the delivery id (same target schema shape). */
export async function retryDeliveryAction(input: unknown): Promise<ActionResult<DeliveryView>> {
  return runAction(async () => {
    const data = subscriptionTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return retryDelivery(ctx, workspace.id, data.id);
  });
}

export async function deleteSubscriptionAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = subscriptionTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return deleteSubscription(ctx, workspace.id, data.id);
  });
}
