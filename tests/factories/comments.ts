import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { commentReactions, comments } from "@/db/schema/comments";
import { mentions, notifications } from "@/db/schema/notifications";
import { now } from "@/lib/time";

export async function createComment(input: {
  ticketId: string;
  authorId: string;
  body?: string;
  bodyJson?: Record<string, unknown>;
  parentId?: string | null;
  deletedAt?: Date | null;
}) {
  const [row] = await db
    .insert(comments)
    .values({
      ticketId: input.ticketId,
      authorId: input.authorId,
      parentCommentId: input.parentId ?? null,
      bodyText: input.body ?? "Test comment",
      bodyJson: input.bodyJson ?? {},
      deletedAt: input.deletedAt ?? null,
    })
    .returning();
  if (!row) throw new Error("Could not create test comment");
  return row;
}

export async function createReaction(input: { commentId: string; userId: string; emoji: string }) {
  const [row] = await db.insert(commentReactions).values(input).onConflictDoNothing().returning();
  return row;
}

export async function createMention(input: { sourceId: string; userId: string }) {
  const [row] = await db
    .insert(mentions)
    .values({ sourceType: "comment", sourceId: input.sourceId, userId: input.userId, createdAt: now() })
    .returning();
  if (!row) throw new Error("Could not create test mention");
  return row;
}

export async function mentionsFor(sourceId: string) {
  return db.select().from(mentions).where(eq(mentions.sourceId, sourceId));
}

export async function notificationsFor(userId: string) {
  return db.select().from(notifications).where(eq(notifications.userId, userId));
}
