import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketDevLinks as DL, type gitConnections as GC } from "@/db/schema/api";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { workspaces as W } from "@/db/schema/workspaces";
import { env, gitlabCaCert, gitlabPrivateHosts } from "@/lib/env";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { branchNameFor } from "@/lib/tickets/branch-name";
import { ticketByKey } from "@/lib/tickets/lookup";
import { formatTicketKey, parseTicketKey } from "@/lib/utils";
import { decryptedGitlabToken, enabledMappingByRepo, enabledMappingsForProject, type GitProviderName } from "./connections";
import { createRemoteBranch, type GitRemote, postRemotePullRequestComment } from "./git-api";
import { githubInstallationToken } from "./github-app";
import { type GitHttpClient, isAllowlistedPrivateHost, pinnedGitRequest } from "./http";
import type { NormalizedEvent } from "./normalize";

export type SyncDeps = {
  http?: GitHttpClient;
  gitlabPrivateHosts?: readonly string[];
  gitlabCaCert?: string;
  githubAppId?: string;
  githubPrivateKeyPem?: string;
  /** Injectable clock for token caching in tests. */
  now?: Date;
  tokens?: { token: string };
};

type ConnectionRow = typeof GC.$inferSelect;

/** Canonical API base for a stored connection row. */
export function apiBaseFor(provider: GitProviderName, baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (provider === "github") return trimmed;
  return trimmed.endsWith("/api/v4") ? trimmed : `${trimmed}/api/v4`;
}

/** Public web base for repository links derived from a stored base URL. */
export function webBaseFor(provider: GitProviderName, baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (provider === "gitlab") return trimmed.replace(/\/api\/v4$/, "");
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname === "api.github.com") return "https://github.com";
    return parsed.origin;
  } catch {
    return "https://github.com";
  }
}

/** Resolves a connection row to a callable remote (token exchange/decrypt). */
export async function resolveRemote(connection: ConnectionRow, deps: SyncDeps = {}): Promise<GitRemote> {
  const http = deps.http ?? pinnedGitRequest;
  const provider = connection.provider as GitProviderName;
  if (provider === "github") {
    if (!connection.installationId) throw new ValidationError("GitHub connection has no installation id");
    const token =
      deps.tokens?.token ??
      (await githubInstallationToken(
        { connectionId: connection.id, installationId: connection.installationId, baseUrl: apiBaseFor("github", connection.baseUrl) },
        http,
        { appId: deps.githubAppId, privateKeyPem: deps.githubPrivateKeyPem, now: deps.now },
      ));
    return { provider, apiBase: apiBaseFor("github", connection.baseUrl), token, allowPrivateNetwork: false, http };
  }
  let hostname = "";
  try {
    hostname = new URL(connection.baseUrl).hostname;
  } catch {
    hostname = "";
  }
  const hosts = deps.gitlabPrivateHosts ?? gitlabPrivateHosts;
  return {
    provider,
    apiBase: apiBaseFor("gitlab", connection.baseUrl),
    token: decryptedGitlabToken(connection),
    allowPrivateNetwork: isAllowlistedPrivateHost(hostname, hosts),
    caCert: deps.gitlabCaCert ?? gitlabCaCert,
    http,
  };
}

export type CreatedTicketBranch = {
  branch: string;
  repo: string;
  provider: GitProviderName;
  existed: boolean;
  url: string | null;
};

function branchWebUrl(provider: GitProviderName, baseUrl: string, repo: string, branch: string): string {
  const web = webBaseFor(provider, baseUrl);
  const path = branch.split("/").map(encodeURIComponent).join("/");
  return provider === "gitlab" ? `${web}/${repo}/-/tree/${path}` : `${web}/${repo}/tree/${path}`;
}

/**
 * Creates (or finds) the ticket branch in a mapped repository and links it.
 * The branch name follows the same rule as the copy-command fallback
 * (`<user>/<KEY>-<slug>`). Requires `ticket:edit`.
 */
export async function createTicketBranch(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: { mappingId?: string; person?: { name?: string | null; email?: string | null } | null },
  deps: SyncDeps = {},
): Promise<CreatedTicketBranch> {
  const { ticket, project } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  const mappings = await enabledMappingsForProject(workspaceId, ticket.projectId);
  const chosen = input.mappingId ? mappings.find(({ mapping }) => mapping.id === input.mappingId) : mappings[0];
  if (!chosen) {
    if (input.mappingId) throw new NotFoundError("Repository mapping not found");
    throw new ValidationError("No repository is mapped to this project. Map one in workspace Settings → Webhooks.", {
      mappingId: "unmapped",
    });
  }
  const { mapping, connection } = chosen;
  const provider = connection.provider as GitProviderName;
  const remote = await resolveRemote(connection, deps);
  const branch = branchNameFor(input.person ?? null, formatTicketKey(project.key, ticket.number), ticket.title);
  const result = await createRemoteBranch(remote, mapping.repoFullName, branch, mapping.defaultBranch);
  const url = branchWebUrl(provider, connection.baseUrl, mapping.repoFullName, branch);
  const { upsertDevLink } = await import("@/lib/devlinks/service");
  await upsertDevLink({
    workspaceId,
    provider,
    kind: "branch",
    externalId: `${mapping.repoFullName}:${branch}`,
    ticketKey: key,
    title: branch,
    url,
    state: "active",
    detail: { branch, repository: mapping.repoFullName },
    actorId: ctx.userId,
  });
  return { branch, repo: mapping.repoFullName, provider, existed: result.existed, url };
}

/**
 * The one-time "Linked to <KEY>: <ticket URL>" comment on newly linked
 * PRs/MRs in mapped repositories. Bodies carry only the key and link —
 * never the ticket title. The claim is atomic on the dev-link row, so
 * concurrent deliveries comment at most once; a failed post releases the
 * claim for the next event.
 */
export async function commentOnLinkedPullRequests(
  input: { workspaceId: string; provider: string; event: NormalizedEvent },
  deps: SyncDeps = {},
): Promise<{ commented: number }> {
  let commented = 0;
  const seen = new Set<string>();
  for (const link of input.event.devLinks) {
    if (link.kind !== "pr" && link.kind !== "mr") continue;
    const dedupe = `${link.externalId} ${link.ticketKey}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const repo = typeof link.detail.repository === "string" ? link.detail.repository : null;
    const number = typeof link.detail.number === "number" ? link.detail.number : null;
    if (!repo || number === null) continue;
    try {
      const found = await enabledMappingByRepo(input.workspaceId, input.provider, repo);
      if (!found) continue;
      const { connection } = found;
      const rows = await db
        .select({ id: DL.id, slug: W.slug, projectKey: P.key, number: I.number })
        .from(DL)
        .innerJoin(I, and(eq(I.id, DL.ticketId), isNull(I.deletedAt)))
        .innerJoin(P, eq(P.id, I.projectId))
        .innerJoin(W, eq(W.id, DL.workspaceId))
        .where(
          and(
            eq(DL.workspaceId, input.workspaceId),
            eq(DL.provider, input.provider),
            eq(DL.externalId, link.externalId),
            eq(P.key, parseTicketKey(link.ticketKey)?.projectKey ?? ""),
            isNull(DL.removedAt),
          ),
        )
        .limit(1);
      const row = rows[0];
      if (!row) continue;
      if (row.number !== parseTicketKey(link.ticketKey)?.number) continue;
      const claimed = await db
        .update(DL)
        .set({ syncCommentedAt: new Date() })
        .where(and(eq(DL.id, row.id), isNull(DL.syncCommentedAt)))
        .returning({ id: DL.id });
      if (!claimed[0]) continue;
      const remote = await resolveRemote(connection, deps);
      const ticketUrl = `${env.APP_URL.replace(/\/+$/, "")}/w/${row.slug}/tickets/${formatTicketKey(row.projectKey, row.number)}`;
      try {
        await postRemotePullRequestComment(remote, repo, number, `Linked to ${link.ticketKey}: ${ticketUrl}`);
        commented += 1;
      } catch (error) {
        await db.update(DL).set({ syncCommentedAt: null }).where(eq(DL.id, row.id));
        logger.error({ err: error, workspaceId: input.workspaceId, repo, number }, "pull request link comment failed; claim released");
      }
    } catch (error) {
      logger.error({ err: error, workspaceId: input.workspaceId }, "pull request link comment skipped");
    }
  }
  return { commented };
}
