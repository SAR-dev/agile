import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketDevLinks as DL, type gitConnections as GC } from "@/db/schema/api";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { workspaces as W } from "@/db/schema/workspaces";
import { env, githubApiUrl, gitlabCaCert, gitlabPrivateHosts } from "@/lib/env";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { branchNameFor } from "@/lib/tickets/branch-name";
import { ticketByKey } from "@/lib/tickets/lookup";
import { formatTicketKey, parseTicketKey } from "@/lib/utils";
import {
  assertInstallationGranted,
  decryptedGitlabToken,
  enabledMappingsByRepo,
  enabledMappingsForProject,
  type GitProviderName,
} from "./connections";
import { createRemoteBranch, type GitRemote, postRemotePullRequestComment } from "./git-api";
import { githubInstallationToken } from "./github-app";
import { type GitHttpClient, isAllowlistedPrivateHost, pinnedGitRequest } from "./http";
import type { NormalizedDevLink } from "./normalize";

export type SyncDeps = {
  http?: GitHttpClient;
  gitlabPrivateHosts?: readonly string[];
  gitlabCaCert?: string;
  githubAppId?: string;
  githubPrivateKeyPem?: string;
  githubInstallations?: readonly string[];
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
    // GitHub Enterprise Cloud with data residency: api.<name>.ghe.com.
    if (parsed.hostname.startsWith("api.") && parsed.hostname.endsWith(".ghe.com")) return `https://${parsed.hostname.slice(4)}`;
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
    if (!connection.installationId) throw new ValidationError({ key: "git.installationRequired" });
    await assertInstallationGranted(connection.workspaceId, connection.installationId, deps.githubInstallations);
    // Never the stored base URL: the App JWT goes to the operator's GitHub only.
    const apiBase = githubApiUrl;
    const token =
      deps.tokens?.token ??
      (await githubInstallationToken({ connectionId: connection.id, installationId: connection.installationId, baseUrl: apiBase }, http, {
        appId: deps.githubAppId,
        privateKeyPem: deps.githubPrivateKeyPem,
        now: deps.now,
      }));
    return { provider, apiBase, token, allowPrivateNetwork: false, http };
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
    if (input.mappingId) throw new NotFoundError({ key: "git.mappingNotFound" });
    throw new ValidationError({ key: "git.noRepository" }, { mappingId: "unmapped" });
  }
  const { mapping, connection } = chosen;
  const provider = connection.provider as GitProviderName;
  const remote = await resolveRemote(connection, deps);
  const branch = branchNameFor(input.person ?? null, formatTicketKey(project.key, ticket.number), ticket.title);
  const result = await createRemoteBranch(remote, mapping.repoFullName, branch, mapping.defaultBranch);
  // The provider's own spelling, so the link matches the one its push webhook makes.
  const { repo } = result;
  const url = branchWebUrl(provider, provider === "github" ? githubApiUrl : connection.baseUrl, repo, branch);
  const { upsertDevLink } = await import("@/lib/devlinks/service");
  await upsertDevLink({
    workspaceId,
    provider,
    kind: "branch",
    externalId: `${repo}:${branch}`,
    ticketKey: key,
    title: branch,
    url,
    state: "active",
    detail: { branch, repository: repo },
    actorId: ctx.userId,
  });
  return { branch, repo, provider, existed: result.existed, url };
}

const hostOf = (url: string | null): string | null => (url && URL.canParse(url) ? new URL(url).host.toLowerCase() : null);

/** What a link comment needs from a dev link; small enough to travel in a job. */
export type CommentLink = Pick<NormalizedDevLink, "kind" | "externalId" | "ticketKey" | "state" | "url" | "detail">;

/**
 * The one-time "Linked to <KEY>: <ticket URL>" comment on newly linked
 * PRs/MRs in mapped repositories. Bodies carry only the key and link —
 * never the ticket title. The claim is atomic on the dev-link row, so
 * concurrent deliveries comment at most once; a failed post releases the
 * claim for the next event.
 */
export async function commentOnLinkedPullRequests(
  input: { workspaceId: string; provider: string; event: { devLinks: CommentLink[] } },
  deps: SyncDeps = {},
): Promise<{ commented: number; failed: number }> {
  let commented = 0;
  let failed = 0;
  const seen = new Set<string>();
  for (const link of input.event.devLinks) {
    if (link.kind !== "pr" && link.kind !== "mr") continue;
    // A backfilled PR that is already finished must not get a comment on its next edit.
    if (link.state === "merged" || link.state === "closed") continue;
    const dedupe = `${link.externalId} ${link.ticketKey}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const repo = typeof link.detail.repository === "string" ? link.detail.repository : null;
    const number = typeof link.detail.number === "number" ? link.detail.number : null;
    if (!repo || number === null) continue;
    try {
      const candidates = await enabledMappingsByRepo(input.workspaceId, input.provider, repo);
      if (candidates.length === 0) continue;
      // The PR must live on the connection's host, or the number means something else there.
      const linkHost = hostOf(link.url);
      const found = candidates.find(({ connection }) => {
        const base = connection.provider === "github" ? githubApiUrl : connection.baseUrl;
        return linkHost !== null && hostOf(webBaseFor(connection.provider as GitProviderName, base)) === linkHost;
      });
      if (!found) {
        logger.warn({ workspaceId: input.workspaceId, repo, linkHost }, "pull request host matches no connection; not commenting");
        continue;
      }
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
      const ticketUrl = `${env.APP_URL.replace(/\/+$/, "")}/w/${row.slug}/tickets/${formatTicketKey(row.projectKey, row.number)}`;
      try {
        const remote = await resolveRemote(connection, deps);
        await postRemotePullRequestComment(remote, repo, number, `Linked to ${link.ticketKey}: ${ticketUrl}`);
        commented += 1;
      } catch (error) {
        failed += 1;
        await db.update(DL).set({ syncCommentedAt: null }).where(eq(DL.id, row.id));
        logger.error({ err: error, workspaceId: input.workspaceId, repo, number }, "pull request link comment failed; claim released");
      }
    } catch (error) {
      failed += 1;
      logger.error({ err: error, workspaceId: input.workspaceId }, "pull request link comment skipped");
    }
  }
  return { commented, failed };
}
