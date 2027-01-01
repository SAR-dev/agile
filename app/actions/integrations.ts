"use server";

import { getTranslations } from "next-intl/server";
import type { ActionResult } from "@/lib/action-result";
import { findUserById } from "@/lib/auth/user";
import { removeDevLink } from "@/lib/devlinks/service";
import { UpstreamError } from "@/lib/errors";
import { backfillConnection } from "@/lib/integrations/backfill";
import { enqueueBackfill } from "@/lib/integrations/backfill-queue";
import {
  createGitConnection,
  createRepositoryMapping,
  type GitConnectionView,
  type RepositoryMappingView,
  scopedConnection,
  setGitConnectionEnabled,
} from "@/lib/integrations/connections";
import {
  type CreatedEndpoint,
  createIntegrationEndpoint,
  deleteIntegrationEndpoint,
  type IntegrationEndpointView,
  rotateIntegrationEndpointSecret,
  setIntegrationEndpointEnabled,
} from "@/lib/integrations/endpoints";
import {
  backfillGitConnectionSchema,
  createGitConnectionSchema,
  createIntegrationEndpointSchema,
  createRepositoryMappingSchema,
  createTicketBranchSchema,
  gitConnectionTargetSchema,
  integrationEndpointTargetSchema,
  removeDevLinkSchema,
  repositoryMappingTargetSchema,
  setGitConnectionEnabledSchema,
  setIntegrationEndpointEnabledSchema,
} from "@/lib/integrations/schemas";
import { preparePullRequestRules } from "@/lib/integrations/status-rules";
import { type CreatedTicketBranch, createTicketBranch } from "@/lib/integrations/sync";
import {
  listConnectionRepositories,
  removeGitConnection,
  removeRepositoryMapping,
  setupRepositoryWebhook,
  testRepositoryWebhook,
  type WebhookRemovalStatus,
  type WebhookSetupStatus,
  type WebhookTestStatus,
} from "@/lib/integrations/webhook-setup";
import { assertCan } from "@/lib/permissions/can";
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

/** Create a two-way Git connection (GitHub App installation or GitLab token). */
export async function createGitConnectionAction(input: unknown): Promise<ActionResult<GitConnectionView>> {
  return runAction(async () => {
    const data = createGitConnectionSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const created =
      data.provider === "github"
        ? await createGitConnection(ctx, workspace.id, {
            provider: "github",
            name: data.name,
            installationId: data.installationId,
          })
        : await createGitConnection(ctx, workspace.id, { provider: "gitlab", name: data.name, baseUrl: data.baseUrl, token: data.token });
    refreshWorkspacePages();
    return created;
  });
}

export async function setGitConnectionEnabledAction(input: unknown): Promise<ActionResult<GitConnectionView>> {
  return runAction(async () => {
    const data = setGitConnectionEnabledSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const updated = await setGitConnectionEnabled(ctx, workspace.id, data.id, data.enabled);
    refreshWorkspacePages();
    return updated;
  });
}

export async function deleteGitConnectionAction(input: unknown): Promise<ActionResult<{ id: string; webhook: WebhookRemovalStatus }>> {
  return runAction(async () => {
    const data = gitConnectionTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const removed = await removeGitConnection(ctx, workspace.id, data.id);
    refreshWorkspacePages();
    return removed;
  });
}

/** Queue (or, in sweep mode, run) a PR/MR backfill for one connection. */
export async function backfillGitConnectionAction(input: unknown): Promise<ActionResult<{ queued: boolean; linked?: number }>> {
  return runAction(async () => {
    const data = backfillGitConnectionSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    // Owner-only, scoped: resolves through the connection row before any work queues.
    assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
    await scopedConnection(workspace.id, data.id);
    if (await enqueueBackfill(data.id)) return { queued: true };
    const result = await backfillConnection(data.id);
    if (result.failures > 0) {
      throw new UpstreamError({ key: "git.backfillFailed", values: { failures: result.failures, mappings: result.mappings } });
    }
    return { queued: false, linked: result.linked };
  });
}

export async function createRepositoryMappingAction(input: unknown): Promise<ActionResult<RepositoryMappingView>> {
  return runAction(async () => {
    const data = createRepositoryMappingSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const choice = { opened: data.openedStatus ?? null, merged: data.mergedStatus ?? null };
    let writeRules = async () => {};
    if (choice.opened || choice.merged) {
      const t = await getTranslations("workspace");
      const names = { "pr.opened": t("gitRuleOpened"), "pr.ready": t("gitRuleReady"), "pr.merged": t("gitRuleMerged") };
      // Refuses a bad status before the repository is saved.
      writeRules = await preparePullRequestRules(ctx, workspace.id, data.projectKey, choice, names);
    }
    const created = await createRepositoryMapping(ctx, workspace.id, data);
    await writeRules();
    refreshWorkspacePages();
    return created;
  });
}

export async function setupRepositoryWebhookAction(input: unknown): Promise<ActionResult<{ status: WebhookSetupStatus }>> {
  return runAction(async () => {
    const data = repositoryMappingTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const result = await setupRepositoryWebhook(ctx, workspace.id, data.id);
    refreshWorkspacePages();
    return result;
  });
}

export async function deleteRepositoryMappingAction(input: unknown): Promise<ActionResult<{ id: string; webhook: WebhookRemovalStatus }>> {
  return runAction(async () => {
    const data = repositoryMappingTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    const removed = await removeRepositoryMapping(ctx, workspace.id, data.id);
    refreshWorkspacePages();
    return removed;
  });
}

/** Create the ticket branch in a mapped repository (copy command stays as fallback). */
export async function createTicketBranchAction(input: unknown): Promise<ActionResult<CreatedTicketBranch>> {
  return runAction(async () => {
    const data = createTicketBranchSchema.parse(input);
    const ctx = await requireCtx();
    const person = await findUserById(ctx.userId).catch(() => null);
    const created = await createTicketBranch(ctx, data.workspaceId, data.key, { mappingId: data.mappingId, person });
    refreshWorkspacePages();
    return created;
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

export async function listRepositoriesAction(
  input: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof listConnectionRepositories>>>> {
  return runAction(async () => {
    const data = gitConnectionTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return listConnectionRepositories(ctx, workspace.id, data.id);
  });
}

export async function testRepositoryWebhookAction(input: unknown): Promise<ActionResult<{ status: WebhookTestStatus }>> {
  return runAction(async () => {
    const data = repositoryMappingTargetSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await getBySlugScoped(ctx, data.slug);
    return testRepositoryWebhook(ctx, workspace.id, data.id);
  });
}
