"use server";

import type { ActionResult } from "@/lib/action-result";
import { createSubscriptionSchema, subscriptionTargetSchema } from "@/lib/webhooks/schemas";
import { createSubscription, deleteSubscription, type SubscriptionView } from "@/lib/webhooks/service";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function createSubscriptionAction(input: unknown): Promise<ActionResult<SubscriptionView>> {
  return runAction(async () => {
    const data = createSubscriptionSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created = await createSubscription(ctx, workspace.id, data);
    refreshWorkspacePages();
    return created;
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
