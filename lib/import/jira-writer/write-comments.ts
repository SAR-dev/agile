import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { importRefs } from "@/db/schema/import";
import type { JiraSourceIssue } from "@/lib/import/jira-model";
import { now } from "@/lib/time";
import { richText } from "./mapping";
import { refFor } from "./refs";
import { resolveAuthor } from "./resolve-author";
import type { ImportContext, ImportOutcome } from "./types";

/** New comments only: per-comment refs keep --update incremental. */
export async function importComments(
  context: ImportContext,
  outcome: ImportOutcome,
  source: JiraSourceIssue,
  issueId: string,
  operatorId: string,
): Promise<void> {
  const authorOptions = { createUsers: context.createUsers ?? false, workspaceId: context.workspace.id };
  const rows = source.commentDetails?.length
    ? source.commentDetails.map((comment) => ({
        externalId: comment.externalId,
        bodyJson: comment.bodyJson,
        bodyText: comment.bodyText,
        authorEmail: comment.author?.email,
        authorName: comment.author?.displayName,
        createdAt: comment.createdAt ? new Date(comment.createdAt) : now(),
      }))
    : source.comments.map((body) => {
        const rich = richText(body);
        return {
          externalId: undefined,
          bodyJson: rich.json as Record<string, unknown>,
          bodyText: rich.text || body,
          authorEmail: undefined,
          authorName: undefined,
          createdAt: source.updated ? new Date(source.updated) : now(),
        };
      });
  for (const comment of rows) {
    const commentRef = comment.externalId ? `comment:${source.key}:${comment.externalId}` : null;
    if (commentRef && (await refFor(context.workspace.id, "jira", commentRef))) continue;
    const authorId = await resolveAuthor(comment.authorEmail, comment.authorName ?? "Unknown", operatorId, authorOptions);
    const [row] = await db
      .insert(comments)
      .values({ issueId, authorId, bodyJson: comment.bodyJson, bodyText: comment.bodyText, createdAt: comment.createdAt })
      .returning({ id: comments.id });
    if (commentRef && row) {
      await db
        .insert(importRefs)
        .values({ workspaceId: context.workspace.id, source: "jira", externalId: commentRef, entityType: "comment", entityId: row.id })
        .onConflictDoNothing();
    }
    outcome.counts.comments = (outcome.counts.comments ?? 0) + 1;
  }
}
