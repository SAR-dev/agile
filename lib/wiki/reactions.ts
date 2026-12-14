import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { pageReactions } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
import { pageWithSpace } from "./shared";
import type { PageReactionView } from "./types";

/** Grouped reaction counts for one page; `reacted` marks the caller's own toggles. */
export async function pageReactionCounts(pageId: string, userId: string): Promise<PageReactionView[]> {
  const rows = await db
    .select({
      emoji: pageReactions.emoji,
      count: sql<number>`count(*)::int`,
      reacted: sql<boolean>`bool_or(${pageReactions.userId} = ${userId})`,
    })
    .from(pageReactions)
    .where(eq(pageReactions.pageId, pageId))
    .groupBy(pageReactions.emoji)
    .orderBy(desc(sql`count(*)`), pageReactions.emoji);
  return rows.map((row) => ({ emoji: row.emoji, count: row.count, reacted: row.reacted }));
}

/** Adds or removes the caller's reaction and returns the fresh counts. */
export async function togglePageReaction(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  emoji: string,
): Promise<PageReactionView[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ pageId: pageReactions.pageId })
      .from(pageReactions)
      .where(and(eq(pageReactions.pageId, page.id), eq(pageReactions.userId, ctx.userId), eq(pageReactions.emoji, emoji)))
      .limit(1);
    if (existing.length > 0) {
      await tx
        .delete(pageReactions)
        .where(and(eq(pageReactions.pageId, page.id), eq(pageReactions.userId, ctx.userId), eq(pageReactions.emoji, emoji)));
    } else if (!(DEFAULT_REACTION_EMOJIS as readonly string[]).includes(emoji)) {
      // Wiki reactions use the shared default set (spaces are not projects);
      // removing an existing reaction above stays allowed regardless.
      throw new ValidationError({ key: "reactionNotAvailable" }, { emoji: "invalid" });
    } else {
      await tx.insert(pageReactions).values({ pageId: page.id, userId: ctx.userId, emoji }).onConflictDoNothing();
    }
  });
  return pageReactionCounts(page.id, ctx.userId);
}
