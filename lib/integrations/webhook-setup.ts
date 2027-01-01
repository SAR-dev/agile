import { decryptSecret } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import {
  deleteGitConnection,
  deleteRepositoryMapping,
  listRepositoryMappings,
  type RepositoryMappingView,
  scopedConnection,
} from "./connections";
import { createIntegrationEndpoint, enabledEndpointsForProvider, listIntegrationEndpoints } from "./endpoints";
import { type GitRemote, listRemoteRepositories, type RemoteRepository } from "./git-api";
import { GitUpstreamError } from "./http";
import { ensureRemoteWebhook, removeRemoteWebhook, testRemoteWebhook } from "./remote-webhook";
import { resolveRemote, type SyncDeps } from "./sync";

export type WebhookSetupStatus = "created" | "exists" | "manual" | "local" | "forbidden" | "failed";

const refused = (error: GitUpstreamError) => [401, 403, 404].includes(error.status ?? 0);

function isLocal(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "[::1]" || host === "0.0.0.0" || host.startsWith("127.");
}

/**
 * Creates the repository's webhook on the Git host, so nobody has to copy a URL
 * and secret by hand. Safe to repeat. Failures are returned, not thrown: the
 * repository mapping stays usable and the setup can be retried.
 */
export async function setupRepositoryWebhook(
  ctx: Ctx,
  workspaceId: string,
  mappingId: string,
  deps: SyncDeps & { appUrl?: string } = {},
): Promise<{ status: WebhookSetupStatus }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const mapping = (await listRepositoryMappings(ctx, workspaceId)).find((row) => row.id === mappingId);
  if (!mapping) throw new NotFoundError({ key: "git.projectNotFound" });
  const appUrl = deps.appUrl ?? env.APP_URL;
  if (isLocal(appUrl)) return { status: "local" };
  const { provider } = mapping;
  const receiverUrl = `${appUrl.replace(/\/+$/, "")}/api/integrations/${provider}`;
  try {
    const remote: GitRemote = await resolveRemote(await scopedConnection(workspaceId, mapping.connectionId), deps);
    const live = (await enabledEndpointsForProvider(provider)).filter((row) => row.workspaceId === workspaceId);
    const status = await ensureRemoteWebhook(remote, mapping.repoFullName, {
      receiverUrl,
      liveEndpointIds: live.map((row) => row.id),
      // Only reached when a hook has to be created.
      endpoint: async () => {
        const name = `Automatic (${provider === "github" ? "GitHub" : "GitLab"})`;
        const own = live.find((row) => row.name === name && row.createdBy === ctx.userId);
        if (own) return { id: own.id, secret: decryptSecret(own.secret) };
        return createIntegrationEndpoint(ctx, workspaceId, { provider, name });
      },
    });
    return { status };
  } catch (error) {
    if (!(error instanceof GitUpstreamError)) throw error;
    return { status: refused(error) ? "forbidden" : "failed" };
  }
}

/** Repositories to choose from when mapping one to a project. */
export async function listConnectionRepositories(
  ctx: Ctx,
  workspaceId: string,
  connectionId: string,
  deps: SyncDeps = {},
): Promise<{ repositories: RemoteRepository[]; truncated: boolean }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  return listRemoteRepositories(await resolveRemote(await scopedConnection(workspaceId, connectionId), deps));
}

export type WebhookTestStatus = "sent" | "missing" | "forbidden" | "failed";

/** The delivery itself arrives at the receiver later and shows as the repository's last event. */
export async function testRepositoryWebhook(
  ctx: Ctx,
  workspaceId: string,
  mappingId: string,
  deps: SyncDeps = {},
): Promise<{ status: WebhookTestStatus }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const mapping = (await listRepositoryMappings(ctx, workspaceId)).find((row) => row.id === mappingId);
  if (!mapping) throw new NotFoundError({ key: "git.mappingNotFound" });
  try {
    const remote = await resolveRemote(await scopedConnection(workspaceId, mapping.connectionId), deps);
    const sent = await testRemoteWebhook(remote, mapping.repoFullName, await endpointIds(ctx, workspaceId, mapping.provider));
    return { status: sent ? "sent" : "missing" };
  } catch (error) {
    if (!(error instanceof GitUpstreamError)) throw error;
    return { status: refused(error) ? "forbidden" : "failed" };
  }
}

/** `kept`: another mapping still needs the hook. `failed`: it has to be deleted on the Git host. */
export type WebhookRemovalStatus = "removed" | "none" | "kept" | "failed";

async function endpointIds(ctx: Ctx, workspaceId: string, provider: string): Promise<string[]> {
  return (await listIntegrationEndpoints(ctx, workspaceId)).filter((row) => row.provider === provider).map((row) => row.id);
}

/** Never throws: a Git host that cannot be reached must not block removing the mapping. */
async function removeHooks(
  ctx: Ctx,
  workspaceId: string,
  leaving: RepositoryMappingView[],
  all: RepositoryMappingView[],
  deps: SyncDeps,
): Promise<WebhookRemovalStatus> {
  const results = new Set<WebhookRemovalStatus>();
  for (const mapping of leaving) {
    try {
      const connection = await scopedConnection(workspaceId, mapping.connectionId);
      let shared = false;
      for (const other of all) {
        if (leaving.some((row) => row.id === other.id) || other.provider !== mapping.provider) continue;
        if (other.repoFullName.toLowerCase() !== mapping.repoFullName.toLowerCase()) continue;
        // Two GitLab instances can hold the same path.
        if ((await scopedConnection(workspaceId, other.connectionId)).baseUrl === connection.baseUrl) shared = true;
      }
      if (shared) {
        results.add("kept");
        continue;
      }
      const remote = await resolveRemote(connection, deps);
      const count = await removeRemoteWebhook(remote, mapping.repoFullName, await endpointIds(ctx, workspaceId, mapping.provider));
      results.add(count > 0 ? "removed" : "none");
    } catch (error) {
      logger.warn({ err: error, workspaceId, repo: mapping.repoFullName }, "could not remove the repository webhook");
      results.add("failed");
    }
  }
  return (["failed", "removed", "kept"] as const).find((status) => results.has(status)) ?? "none";
}

export async function removeRepositoryMapping(
  ctx: Ctx,
  workspaceId: string,
  mappingId: string,
  deps: SyncDeps = {},
): Promise<{ id: string; webhook: WebhookRemovalStatus }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const all = await listRepositoryMappings(ctx, workspaceId);
  const leaving = all.filter((row) => row.id === mappingId);
  const webhook = await removeHooks(ctx, workspaceId, leaving, all, deps);
  return { ...(await deleteRepositoryMapping(ctx, workspaceId, mappingId)), webhook };
}

export async function removeGitConnection(
  ctx: Ctx,
  workspaceId: string,
  connectionId: string,
  deps: SyncDeps = {},
): Promise<{ id: string; webhook: WebhookRemovalStatus }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await scopedConnection(workspaceId, connectionId);
  const all = await listRepositoryMappings(ctx, workspaceId);
  const leaving = all.filter((row) => row.connectionId === connectionId);
  const webhook = await removeHooks(ctx, workspaceId, leaving, all, deps);
  return { ...(await deleteGitConnection(ctx, workspaceId, connectionId)), webhook };
}
