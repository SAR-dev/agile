import { decryptSecret } from "@/lib/auth/crypto";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { listRepositoryMappings, scopedConnection } from "./connections";
import { createIntegrationEndpoint, enabledEndpointsForProvider } from "./endpoints";
import type { GitRemote } from "./git-api";
import { GitUpstreamError } from "./http";
import { ensureRemoteWebhook } from "./remote-webhook";
import { resolveRemote, type SyncDeps } from "./sync";

export type WebhookSetupStatus = "created" | "exists" | "manual" | "local" | "forbidden" | "failed";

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
    return { status: [401, 403, 404].includes(error.status ?? 0) ? "forbidden" : "failed" };
  }
}
