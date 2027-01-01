import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db/index";
import { gitConnections as GC } from "@/db/schema/api";
import { env } from "@/lib/env";
import { sendJob } from "@/lib/jobs/boss";
import { logger } from "@/lib/logger";
import { type CommentLink, commentOnLinkedPullRequests } from "./sync";

type CommentRequest = { workspaceId: string; provider: string; event: { devLinks: CommentLink[] } };

/**
 * Moves PR/MR link comments off the webhook request: providers give up after
 * about 10 seconds and GitLab disables hooks that keep timing out. With a
 * worker this is a retried `git.comment` job; otherwise (sweep mode, or the
 * queue is down) it runs after the response. Never throws.
 */
export async function queueLinkComments({ workspaceId, provider, event }: CommentRequest): Promise<void> {
  const links = event.devLinks
    .filter((link) => (link.kind === "pr" || link.kind === "mr") && link.state !== "merged" && link.state !== "closed")
    .map(({ kind, externalId, ticketKey, state, url, detail }) => ({
      kind,
      externalId,
      ticketKey,
      state,
      url,
      detail: { repository: detail.repository, number: detail.number },
    }));
  if (links.length === 0) return;
  try {
    // Most workspaces only receive webhooks: queue nothing for them.
    const [connection] = await db
      .select({ id: GC.id })
      .from(GC)
      .where(and(eq(GC.workspaceId, workspaceId), eq(GC.provider, provider), eq(GC.enabled, true)))
      .limit(1);
    if (!connection) return;
    const data = { workspaceId, provider, links };
    if (env.JOB_DISPATCH !== "sweep") {
      try {
        const options = { retryLimit: 5, retryDelay: 60, retryBackoff: true, expireInSeconds: 300 };
        if (await sendJob("git.comment", data, options, "standard")) return;
      } catch (error) {
        logger.error({ err: error, workspaceId }, "could not queue pull request link comment");
      }
    }
    const run = async () => {
      await commentOnLinkedPullRequests({ workspaceId, provider, event: { devLinks: links } });
    };
    try {
      after(run);
    } catch {
      // Outside a request there is no response to wait for.
      await run();
    }
  } catch (error) {
    logger.error({ err: error, workspaceId }, "pull request link comment skipped");
  }
}
