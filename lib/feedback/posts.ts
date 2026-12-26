import { and, asc, desc, eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db/index";
import { feedbackPosts as P, feedbackPhotos as Ph, feedbackReplies as R, feedbackVotes as V } from "@/db/schema/feedback";
import { users as U } from "@/db/schema/identity";
import { logAdminAction } from "@/lib/admin/audit";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { assertCanDelete, assertCanSetStatus } from "./access";
import { attachPhotos, listPhotos } from "./photos";
import { type createPostSchema, type createReplySchema, FEEDBACK_PAGE_SIZE, type listPostsSchema, type setStatusSchema } from "./schemas";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const voteCount = sql<number>`(select count(*)::int from ${V} where ${V.postId} = ${P}.id)`;
const replyCount = sql<number>`(select count(*)::int from ${R} where ${R.postId} = ${P}.id and ${R.deletedAt} is null)`;
const photoCount = sql<number>`(select count(*)::int from ${Ph} where ${Ph.postId} = ${P}.id and ${Ph.deletedAt} is null)`;
const votedBy = (userId: string) => sql<boolean>`exists (select 1 from ${V} where ${V.postId} = ${P}.id and ${V.userId} = ${userId})`;

/** Locks a live post for the rest of the transaction, so it cannot be deleted underneath a vote or reply. */
async function lockPost(tx: Tx, postId: string): Promise<void> {
  const [row] = await tx
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.id, postId), isNull(P.deletedAt)))
    .for("share");
  if (!row) throw new NotFoundError("Not found");
}

function summaryColumns(ctx: Ctx) {
  return {
    id: P.id,
    kind: P.kind,
    status: P.status,
    title: P.title,
    authorId: P.authorId,
    authorName: U.name,
    createdAt: P.createdAt,
    votes: voteCount,
    replies: replyCount,
    voted: votedBy(ctx.userId),
  };
}

export async function listPosts(ctx: Ctx, input: z.output<typeof listPostsSchema>) {
  const filters: SQL[] = [isNull(P.deletedAt)];
  if (input.kind) filters.push(eq(P.kind, input.kind));
  if (input.status) filters.push(eq(P.status, input.status));
  const newest = [desc(P.createdAt), desc(P.id)];
  const rows = await db
    .select({ ...summaryColumns(ctx), excerpt: sql<string>`left(${P.body}, 200)`, photoCount })
    .from(P)
    .innerJoin(U, eq(U.id, P.authorId))
    .where(and(...filters))
    .orderBy(...(input.sort === "votes" ? [desc(voteCount), ...newest] : newest))
    .limit(FEEDBACK_PAGE_SIZE + 1)
    .offset((input.page - 1) * FEEDBACK_PAGE_SIZE);
  return { items: rows.slice(0, FEEDBACK_PAGE_SIZE), hasMore: rows.length > FEEDBACK_PAGE_SIZE };
}

export async function getPost(ctx: Ctx, postId: string) {
  const [post] = await db
    .select({ ...summaryColumns(ctx), body: P.body })
    .from(P)
    .innerJoin(U, eq(U.id, P.authorId))
    .where(and(eq(P.id, postId), isNull(P.deletedAt)));
  if (!post) throw new NotFoundError("Not found");
  const replies = await db
    .select({
      id: R.id,
      body: R.body,
      authorId: R.authorId,
      authorName: U.name,
      authorAvatarKey: U.avatarKey,
      authorRole: U.systemRole,
      createdAt: R.createdAt,
    })
    .from(R)
    .innerJoin(U, eq(U.id, R.authorId))
    .where(and(eq(R.postId, postId), isNull(R.deletedAt)))
    .orderBy(asc(R.createdAt), asc(R.id));
  const photos = await listPhotos(
    postId,
    replies.map((reply) => reply.id),
  );
  return {
    ...post,
    photos: photos.filter((photo) => photo.postId === postId),
    replyList: replies.map(({ authorRole, ...reply }) => ({
      ...reply,
      byAdmin: authorRole === "admin",
      photos: photos.filter((photo) => photo.replyId === reply.id),
    })),
  };
}

export async function createPost(ctx: Ctx, input: z.output<typeof createPostSchema>): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [post] = await tx
      .insert(P)
      .values({ authorId: ctx.userId, kind: input.kind, title: input.title, body: input.body })
      .returning({ id: P.id });
    if (!post) throw new Error("Post insert returned no row");
    await attachPhotos(tx, ctx, { postId: post.id }, input.photoIds);
    return post;
  });
}

export async function createReply(ctx: Ctx, input: z.output<typeof createReplySchema>): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    await lockPost(tx, input.postId);
    const [reply] = await tx.insert(R).values({ postId: input.postId, authorId: ctx.userId, body: input.body }).returning({ id: R.id });
    if (!reply) throw new Error("Reply insert returned no row");
    await attachPhotos(tx, ctx, { replyId: reply.id }, input.photoIds);
    return reply;
  });
}

/** Sets or removes the caller's vote. Repeating either is a no-op. */
export async function setVote(ctx: Ctx, postId: string, voted: boolean): Promise<{ votes: number; voted: boolean }> {
  return db.transaction(async (tx) => {
    await lockPost(tx, postId);
    if (voted) await tx.insert(V).values({ postId, userId: ctx.userId }).onConflictDoNothing();
    else await tx.delete(V).where(and(eq(V.postId, postId), eq(V.userId, ctx.userId)));
    return { votes: await tx.$count(V, eq(V.postId, postId)), voted };
  });
}

export async function setStatus(ctx: Ctx, input: z.output<typeof setStatusSchema>): Promise<{ id: string }> {
  assertCanSetStatus(ctx);
  const [row] = await db
    .update(P)
    .set({ status: input.status })
    .where(and(eq(P.id, input.postId), isNull(P.deletedAt)))
    .returning({ id: P.id });
  if (!row) throw new NotFoundError("Not found");
  await logAdminAction(ctx, "feedback:set-status", "feedback_post", row.id, { status: input.status });
  return row;
}

/** Soft-deletes the post with its replies and all their photos. */
export async function deletePost(ctx: Ctx, postId: string): Promise<{ id: string }> {
  const authorId = await db.transaction(async (tx) => {
    const [post] = await tx
      .select({ authorId: P.authorId })
      .from(P)
      .where(and(eq(P.id, postId), isNull(P.deletedAt)))
      .for("update");
    if (!post) throw new NotFoundError("Not found");
    assertCanDelete(ctx, post.authorId);
    const deletedAt = now();
    const replyIds = (await tx.select({ id: R.id }).from(R).where(eq(R.postId, postId))).map((reply) => reply.id);
    await tx
      .update(Ph)
      .set({ deletedAt })
      .where(and(isNull(Ph.deletedAt), or(eq(Ph.postId, postId), inArray(Ph.replyId, replyIds))));
    await tx
      .update(R)
      .set({ deletedAt })
      .where(and(eq(R.postId, postId), isNull(R.deletedAt)));
    await tx.update(P).set({ deletedAt }).where(eq(P.id, postId));
    return post.authorId;
  });
  if (authorId !== ctx.userId) await logAdminAction(ctx, "feedback:delete-post", "feedback_post", postId, { authorId });
  return { id: postId };
}

export async function deleteReply(ctx: Ctx, replyId: string): Promise<{ id: string }> {
  const authorId = await db.transaction(async (tx) => {
    const [reply] = await tx
      .select({ authorId: R.authorId })
      .from(R)
      .where(and(eq(R.id, replyId), isNull(R.deletedAt)))
      .for("update");
    if (!reply) throw new NotFoundError("Not found");
    assertCanDelete(ctx, reply.authorId);
    const deletedAt = now();
    await tx
      .update(Ph)
      .set({ deletedAt })
      .where(and(eq(Ph.replyId, replyId), isNull(Ph.deletedAt)));
    await tx.update(R).set({ deletedAt }).where(eq(R.id, replyId));
    return reply.authorId;
  });
  if (authorId !== ctx.userId) await logAdminAction(ctx, "feedback:delete-reply", "feedback_reply", replyId, { authorId });
  return { id: replyId };
}
