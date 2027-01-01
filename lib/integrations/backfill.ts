import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { gitConnections as GC, projectRepositories as PR } from "@/db/schema/api";
import { one } from "@/lib/db/one";
import { logger } from "@/lib/logger";
import { now } from "@/lib/time";
import type { GitProviderName } from "./connections";
import { listRemotePullRequests } from "./git-api";
import { type NormalizedEvent, normalizeEvent } from "./normalize";
import { storeEvent } from "./process";
import { resolveRemote, type SyncDeps } from "./sync";

/**
 * Backfill (Phase 5): lists open and recently-closed/merged PRs/MRs from the
 * provider API for every enabled mapping of a connection and stores them
 * through the same normalize → store path webhooks use — deliberately
 * without dispatching automations and without posting link comments, so a
 * first sync never rewrites ticket history.
 */
function synthesizeEvent(
  provider: GitProviderName,
  repo: string,
  pr: Awaited<ReturnType<typeof listRemotePullRequests>>[number],
): NormalizedEvent | null {
  if (provider === "github") {
    const closed = pr.state === "closed" || pr.state === "merged";
    return normalizeEvent("github", {
      action: closed ? "closed" : "opened",
      pull_request: {
        id: pr.id ?? undefined,
        number: pr.number,
        title: pr.title,
        body: pr.body,
        html_url: pr.url ?? undefined,
        draft: pr.state === "draft",
        merged: pr.state === "merged",
        merged_at: pr.state === "merged" ? (pr.updatedAt ?? "2020-01-01T00:00:00Z") : null,
        state: closed ? "closed" : "open",
        merge_commit_sha: pr.mergeSha ?? undefined,
        head: { ref: pr.branch ?? undefined, sha: pr.headSha ?? undefined },
        user: { login: pr.author ?? undefined },
      },
      repository: { full_name: repo },
    });
  }
  return normalizeEvent("gitlab", {
    object_kind: "merge_request",
    project: { path_with_namespace: repo },
    user: { username: pr.author ?? undefined },
    object_attributes: {
      iid: pr.number,
      title: pr.title,
      description: pr.body,
      state: pr.state === "merged" ? "merged" : pr.state === "closed" ? "closed" : "opened",
      draft: pr.state === "draft",
      work_in_progress: pr.state === "draft",
      action: pr.state === "merged" ? "merge" : pr.state === "closed" ? "close" : "open",
      source_branch: pr.branch ?? undefined,
      last_commit: pr.headSha ? { id: pr.headSha } : undefined,
      merge_commit_sha: pr.mergeSha ?? undefined,
      url: pr.url ?? undefined,
    },
  });
}

export type BackfillResult = { connectionId: string; mappings: number; linked: number; skipped: number; failures: number };

export async function backfillConnection(connectionId: string, deps: SyncDeps = {}): Promise<BackfillResult> {
  const connection = await one(db.select().from(GC).where(eq(GC.id, connectionId)).limit(1));
  if (!connection?.enabled) return { connectionId, mappings: 0, linked: 0, skipped: 0, failures: 0 };
  const mappings = await db
    .select()
    .from(PR)
    .where(and(eq(PR.connectionId, connectionId), eq(PR.enabled, true)));
  const provider = connection.provider as GitProviderName;
  const remote = await resolveRemote(connection, deps);
  let linked = 0;
  let skipped = 0;
  let failures = 0;
  for (const mapping of mappings) {
    try {
      const prs = await listRemotePullRequests(remote, mapping.repoFullName, deps.now ?? new Date());
      for (const pr of prs) {
        const event = synthesizeEvent(provider, mapping.repoFullName, pr);
        if (!event) {
          skipped += 1;
          continue;
        }
        // A PR list says nothing about CI; "pending" would never resolve.
        for (const link of event.devLinks) delete link.detail.checks;
        const stored = await storeEvent({ workspaceId: connection.workspaceId, actorUserId: connection.createdBy, event });
        linked += stored.linked;
        skipped += stored.skipped;
      }
    } catch (error) {
      failures += 1;
      logger.error({ err: error, connectionId, repo: mapping.repoFullName }, "git backfill mapping failed");
    }
  }
  if (failures === 0) await db.update(GC).set({ lastBackfilledAt: now(), updatedAt: now() }).where(eq(GC.id, connectionId));
  return { connectionId, mappings: mappings.length, linked, skipped, failures };
}
