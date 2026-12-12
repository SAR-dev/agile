import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { users } from "@/db/schema/identity";
import { mentions } from "@/db/schema/notifications";
import { pageComments } from "@/db/schema/wiki";
import { diffMentions, parseMentions } from "@/lib/comments/mentions";
import { one } from "@/lib/db/one";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import type { PageCommentInput } from "./schemas";
import { loadSpace, pageWithSpace, spaceByKey } from "./shared";
import type { PageCommentView } from "./types";
import { pageWatcherIds } from "./watch";

type PageCommentRow = {
  id: string;
  parentCommentId: string | null;
  authorId: string;
  name: string;
  bodyText: string;
  bodyJson: Record<string, unknown>;
  anchorJson: Record<string, unknown> | null;
  resolvedAt: Date | null;
  createdAt: Date;
  editedAt: Date | null;
};

function commentRowFields() {
  return {
    id: pageComments.id,
    parentCommentId: pageComments.parentCommentId,
    authorId: pageComments.authorId,
    name: users.name,
    bodyText: pageComments.bodyText,
    bodyJson: pageComments.bodyJson,
    anchorJson: pageComments.anchorJson,
    resolvedAt: pageComments.resolvedAt,
    createdAt: pageComments.createdAt,
    editedAt: pageComments.editedAt,
  };
}

function toCommentView(row: PageCommentRow): PageCommentView {
  const anchor = row.anchorJson as { from?: number; to?: number; quote?: string } | null;
  return {
    id: row.id,
    parentCommentId: row.parentCommentId,
    authorId: row.authorId,
    author: row.name,
    bodyText: row.bodyText,
    bodyJson: row.bodyJson,
    anchor:
      anchor && typeof anchor.from === "number" && typeof anchor.to === "number"
        ? { from: anchor.from, to: anchor.to, quote: anchor.quote ?? "" }
        : null,
    resolved: row.resolvedAt !== null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    replies: [],
  };
}

async function pageCommentInPage(pageId: string, commentId: string) {
  const row = await one(
    db
      .select()
      .from(pageComments)
      .where(and(eq(pageComments.id, commentId), eq(pageComments.pageId, pageId), isNull(pageComments.deletedAt)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Comment not found");
  return row;
}

async function fetchPageComments(pageId: string): Promise<PageCommentRow[]> {
  return db
    .select(commentRowFields())
    .from(pageComments)
    .innerJoin(users, eq(users.id, pageComments.authorId))
    .where(and(eq(pageComments.pageId, pageId), isNull(pageComments.deletedAt)))
    .orderBy(asc(pageComments.createdAt));
}

async function singlePageComment(commentId: string): Promise<PageCommentView | null> {
  const [row] = await db
    .select(commentRowFields())
    .from(pageComments)
    .innerJoin(users, eq(users.id, pageComments.authorId))
    .where(eq(pageComments.id, commentId))
    .limit(1);
  return row ? toCommentView(row) : null;
}

export async function listPageComments(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<PageCommentView[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const rows = await fetchPageComments(page.id);
  const nodes = new Map(rows.map((row) => [row.id, toCommentView(row)]));
  const roots: PageCommentView[] = [];
  for (const row of rows) {
    const node = nodes.get(row.id);
    if (!node) continue;
    const parent = row.parentCommentId ? nodes.get(row.parentCommentId) : undefined;
    if (parent && parent.parentCommentId === null) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

export async function addPageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: PageCommentInput,
): Promise<PageCommentView> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const mentioned = (await parseMentions(input.bodyText, workspaceId)).filter((id) => id !== ctx.userId);
  const written = await db.transaction(async (tx) => {
    let parentAuthor: string | null = null;
    if (input.parentCommentId) {
      const parent = await one(
        tx
          .select({ authorId: pageComments.authorId })
          .from(pageComments)
          .where(
            and(
              eq(pageComments.id, input.parentCommentId),
              eq(pageComments.pageId, page.id),
              isNull(pageComments.parentCommentId),
              isNull(pageComments.deletedAt),
            ),
          )
          .limit(1),
      );
      if (!parent) throw new ValidationError("Replies must target a top-level comment on this page", { parentCommentId: "invalid" });
      parentAuthor = parent.authorId;
    }
    const attachmentIds = input.attachmentIds ?? [];
    if (attachmentIds.length > 0) {
      // Files come from the client, so verify they really belong to this page.
      const owned = await tx
        .select({ id: attachments.id })
        .from(attachments)
        .where(and(eq(attachments.workspaceId, workspaceId), eq(attachments.pageId, page.id), inArray(attachments.id, attachmentIds)));
      if (owned.length !== new Set(attachmentIds).size) throw new NotFoundError("Attachment not found");
    }
    const [row] = await tx
      .insert(pageComments)
      .values({
        pageId: page.id,
        authorId: ctx.userId,
        parentCommentId: input.parentCommentId ?? null,
        bodyText: input.bodyText,
        bodyJson: input.bodyJson ?? { type: "doc" },
        anchorJson: input.anchor ? { from: input.anchor.from, to: input.anchor.to, quote: input.anchor.quote } : null,
        anchorVersionId: page.currentVersionId,
      })
      .returning({ id: pageComments.id });
    if (!row) throw new ValidationError("Comment could not be created");
    if (mentioned.length > 0) {
      await tx
        .insert(mentions)
        .values(mentioned.map((userId) => ({ sourceType: "page_comment" as const, sourceId: row.id, userId })))
        .onConflictDoNothing();
    }
    return { id: row.id, parentAuthor };
  });

  const notified = new Set([ctx.userId, ...mentioned]);
  const notices: { userId: string; type: "mentioned" | "replied" | "page_commented" }[] = mentioned.map((userId) => ({
    userId,
    type: "mentioned" as const,
  }));
  if (written.parentAuthor && !notified.has(written.parentAuthor)) {
    notified.add(written.parentAuthor);
    notices.push({ userId: written.parentAuthor, type: "replied" });
  }
  if (page.createdBy !== ctx.userId && !notified.has(page.createdBy)) notices.push({ userId: page.createdBy, type: "page_commented" });
  // Watchers (C3/F9) join the same deduped fan-out.
  const { s: space } = await loadSpace(ctx, workspaceId, spaceKey).catch(() => ({ s: null, memberAccess: null }));
  if (space) {
    for (const userId of await pageWatcherIds(workspaceId, space, page)) {
      if (notified.has(userId)) continue;
      notified.add(userId);
      notices.push({ userId, type: "page_commented" });
    }
  }
  await Promise.all(
    notices.map((notice) =>
      notifyUser({
        userId: notice.userId,
        workspaceId,
        actorId: ctx.userId,
        type: notice.type,
        pageId: page.id,
        pageCommentId: written.id,
        payload: { excerpt: input.bodyText.slice(0, 200), pageTitle: page.title },
      }),
    ),
  );
  const created = await singlePageComment(written.id);
  if (!created) throw new ValidationError("Comment could not be created");
  return created;
}

export async function updatePageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  commentId: string,
  input: { bodyText: string; bodyJson: Record<string, unknown> | null },
): Promise<PageCommentView> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const current = await pageCommentInPage(page.id, commentId);
  if (current.authorId !== ctx.userId) throw new ForbiddenError("Only the author can edit this comment");
  const mentioned = (await parseMentions(input.bodyText, workspaceId)).filter((id) => id !== ctx.userId);
  const added = await db.transaction(async (tx) => {
    const scope = and(eq(mentions.sourceType, "page_comment"), eq(mentions.sourceId, commentId));
    const previous = (await tx.select({ userId: mentions.userId }).from(mentions).where(scope)).map((row) => row.userId);
    const diff = diffMentions(previous, mentioned);
    if (diff.removed.length > 0) await tx.delete(mentions).where(and(scope, inArray(mentions.userId, diff.removed)));
    if (diff.added.length > 0) {
      await tx
        .insert(mentions)
        .values(diff.added.map((userId) => ({ sourceType: "page_comment" as const, sourceId: commentId, userId })))
        .onConflictDoNothing();
    }
    await tx
      .update(pageComments)
      .set({ bodyText: input.bodyText, bodyJson: input.bodyJson ?? { type: "doc" }, editedAt: now() })
      .where(eq(pageComments.id, commentId));
    return diff.added;
  });
  await Promise.all(
    added.map((userId) =>
      notifyUser({
        userId,
        workspaceId,
        actorId: ctx.userId,
        type: "mentioned",
        pageId: page.id,
        pageCommentId: commentId,
        payload: { excerpt: input.bodyText.slice(0, 200), pageTitle: page.title },
      }),
    ),
  );
  const updated = await singlePageComment(commentId);
  if (!updated) throw new NotFoundError("Comment not found");
  return updated;
}

export async function deletePageComment(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, commentId: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const current = await pageCommentInPage(page.id, commentId);
  if (current.authorId !== ctx.userId) await spaceByKey(ctx, workspaceId, spaceKey, "space:access");
  await db.update(pageComments).set({ deletedAt: now() }).where(eq(pageComments.id, commentId));
}

export async function resolvePageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  commentId: string,
  resolved: boolean,
): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const current = await pageCommentInPage(page.id, commentId);
  if (current.parentCommentId !== null) throw new ValidationError("Only top-level comments can be resolved");
  if (current.authorId !== ctx.userId) await spaceByKey(ctx, workspaceId, spaceKey, "space:access");
  await db
    .update(pageComments)
    .set({ resolvedAt: resolved ? now() : null, resolvedBy: resolved ? ctx.userId : null })
    .where(eq(pageComments.id, commentId));
}
