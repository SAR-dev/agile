"use server";

import type { ActionResult } from "@/lib/action-result";
import { removeDevLink } from "@/lib/devlinks/service";
import {
  type CreatedEndpoint,
  createIntegrationEndpoint,
  deleteIntegrationEndpoint,
  type IntegrationEndpointView,
  rotateIntegrationEndpointSecret,
  setIntegrationEndpointEnabled,
} from "@/lib/integrations/endpoints";
import {
  createIntegrationEndpointSchema,
  integrationEndpointTargetSchema,
  removeDevLinkSchema,
  setIntegrationEndpointEnabledSchema,
} from "@/lib/integrations/schemas";
import { getBySlugScoped } from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/** Create an inbound integration endpoint; the secret is returned once (G2). */
export async function createIntegrationEndpointAction(input: unknown): Promise<ActionResult<CreatedEndpoint>> {
  return runAction(async () => {
    const data = createIntegrationEndpointSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created = await createIntegrationEndpoint(ctx, workspace.id, data);
    refreshWorkspacePages();
    return created;
  });
}

/** Rotate an endpoint secret; the new secret is returned once (G2). */
export async function rotateIntegrationEndpointAction(input: unknown): Promise<ActionResult<CreatedEndpoint>> {
  return runAction(async () => {
    const data = integrationEndpointTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const rotated = await rotateIntegrationEndpointSecret(ctx, workspace.id, data.id);
    refreshWorkspacePages();
    return rotated;
  });
}

/** Enable/disable an inbound endpoint (G2). */
export async function setIntegrationEndpointEnabledAction(input: unknown): Promise<ActionResult<IntegrationEndpointView>> {
  return runAction(async () => {
    const data = setIntegrationEndpointEnabledSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const updated = await setIntegrationEndpointEnabled(ctx, workspace.id, data.id, data.enabled);
    refreshWorkspacePages();
    return updated;
  });
}

/** Delete an inbound endpoint (G2). */
export async function deleteIntegrationEndpointAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = integrationEndpointTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const removed = await deleteIntegrationEndpoint(ctx, workspace.id, data.id);
    refreshWorkspacePages();
    return removed;
  });
}

/** Unlink a branch, commit or PR from a ticket. */
export async function removeDevLinkAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = removeDevLinkSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await removeDevLink(ctx, data.workspaceId, data.key, data.linkId);
    refreshWorkspacePages();
    return removed;
  });
}
