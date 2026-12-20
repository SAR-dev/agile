import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { users } from "@/db/schema/identity";
import { mentions } from "@/db/schema/notifications";
import { pageCommentReactions, pageComments, pagePermissions, spaceMembers } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { diffMentions, parseMentions } from "@/lib/comments/mentions";
import { one } from "@/lib/db/one";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import type { Ctx, SpaceAccess, WorkspaceRole } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import type { PageCommentInput } from "./schemas";
import { loadSpace, pageAccessOf, pageWithSpace, spaceByKey } from "./shared";
import type { PageCommentPage, PageCommentView } from "./types";
import { pageWatcherIds } from "./watch";

type PageCommentRow = {
  id: string;
  parentCommentId: string | null;
  authorId: string;
  name: string;
  avatarKey: string | null;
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
    avatarKey: users.avatarKey,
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
    authorAvatarUrl: avatarSrc(row.authorId, row.avatarKey),
    bodyText: row.bodyText,
    bodyJson: row.bodyJson,
    anchor:
      anchor && typeof anchor.from === "number" && typeof anchor.to === "number"
        ? { from: anchor.from, to: anchor.to, quote: anchor.quote ?? "" }
        : null,
    resolved: row.resolvedAt !== null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    reactions: [],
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

export const PAGE_COMMENTS_PAGE_SIZE = 20;

/** Keyset cursor for the root list: the last row's (created_at, id), newest-first. */
function encodeCommentCursor(cursor: { createdAt: Date; id: string }): string {
  return Buffer.from(JSON.stringify({ c: cursor.createdAt.toISOString(), i: cursor.id })).toString("base64url");
}

const CURSOR_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function decodeCommentCursor(raw: string): { c: string; i: string } | null {
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { c?: unknown; i?: unknown };
    return typeof value.c === "string" && typeof value.i === "string" && CURSOR_UUID.test(value.i) ? { c: value.c, i: value.i } : null;
  } catch {
    return null;
  }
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

/**
 * One page of a page's root comments, newest first. Replies of the loaded roots come with them,
 * oldest first. `nextCursor` pages the earlier roots on demand.
 */
export async function listPageComments(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  opts: { cursor?: string | null; limit?: number } = {},
): Promise<PageCommentPage> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? PAGE_COMMENTS_PAGE_SIZE), 1), 100);
  const after = opts.cursor ? decodeCommentCursor(opts.cursor) : null;
  const rows = await db
    .select(commentRowFields())
    .from(pageComments)
    .innerJoin(users, eq(users.id, pageComments.authorId))
    .where(
      and(
        eq(pageComments.pageId, page.id),
        isNull(pageComments.parentCommentId),
        isNull(pageComments.deletedAt),
        after ? sql`(${pageComments.createdAt}, ${pageComments.id}) < (${after.c}::timestamptz, ${after.i}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(pageComments.createdAt), desc(pageComments.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const rootRows = hasMore ? rows.slice(0, limit) : rows;
  const rootIds = rootRows.map((row) => row.id);
  const replyRows =
    rootIds.length > 0
      ? await db
          .select(commentRowFields())
          .from(pageComments)
          .innerJoin(users, eq(users.id, pageComments.authorId))
          .where(and(inArray(pageComments.parentCommentId, rootIds), isNull(pageComments.deletedAt)))
          .orderBy(asc(pageComments.createdAt), asc(pageComments.id))
      : [];

  const nodes = new Map([...rootRows, ...replyRows].map((row) => [row.id, toCommentView(row)]));
  const roots: PageCommentView[] = [];
  for (const row of rootRows) {
    const node = nodes.get(row.id);
    if (node) roots.push(node);
  }
  const repliesByParent = new Map<string, PageCommentView[]>();
  for (const row of replyRows) {
    const node = row.parentCommentId ? nodes.get(row.id) : undefined;
    if (!node || !row.parentCommentId) continue;
    const list = repliesByParent.get(row.parentCommentId) ?? [];
    list.push(node);
    repliesByParent.set(row.parentCommentId, list);
  }
  for (const root of roots) root.replies = repliesByParent.get(root.id) ?? [];

  const reactions = await loadPageCommentReactions([...nodes.keys()], ctx.userId);
  for (const [commentId, list] of reactions) {
    const node = nodes.get(commentId);
    if (node) node.reactions = list;
  }
  const last = rootRows.at(-1);
  return { roots, nextCursor: hasMore && last ? encodeCommentCursor({ createdAt: last.createdAt, id: last.id }) : null };
}

/** Reaction chips per comment: counts plus whether the viewer reacted, ordered by count then emoji. */
async function loadPageCommentReactions(
  commentIds: readonly string[],
  viewerId: string,
): Promise<Map<string, { emoji: string; count: number; reacted?: boolean }[]>> {
  const out = new Map<string, { emoji: string; count: number; reacted?: boolean }[]>();
  if (commentIds.length === 0) return out;
  const rows = await db
    .select({ commentId: pageCommentReactions.commentId, emoji: pageCommentReactions.emoji, userId: pageCommentReactions.userId })
    .from(pageCommentReactions)
    .where(inArray(pageCommentReactions.commentId, [...commentIds]));
  for (const row of rows) {
    const list = out.get(row.commentId) ?? [];
    const existing = list.find((reaction) => reaction.emoji === row.emoji);
    if (existing) {
      existing.count += 1;
      if (row.userId === viewerId) existing.reacted = true;
    } else {
      list.push({ emoji: row.emoji, count: 1, reacted: row.userId === viewerId ? true : undefined });
    }
    out.set(row.commentId, list);
  }
  for (const list of out.values()) list.sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji));
  return out;
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Subset of mentioned users who can actually view this page. Mentions must
 * never notify (or email excerpts to) users without page access, mirroring
 * the project-visibility filter on issue comments.
 */
async function viewableMentions(
  workspaceId: string,
  space: { id: string; defaultAccess: SpaceAccess },
  page: { id: string; inheritSpaceAccess: boolean },
  mentioned: string[],
  executor: Executor = db,
): Promise<string[]> {
  if (mentioned.length === 0) return mentioned;
  const [memberRows, spaceRows, grantRows] = await Promise.all([
    executor
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), inArray(memberships.userId, mentioned))),
    executor
      .select({ userId: spaceMembers.userId, access: spaceMembers.access })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, space.id), inArray(spaceMembers.userId, mentioned))),
    executor
      .select({ userId: pagePermissions.userId, access: pagePermissions.access })
      .from(pagePermissions)
      .where(and(eq(pagePermissions.pageId, page.id), inArray(pagePermissions.userId, mentioned))),
  ]);
  const roleByUser = new Map(memberRows.map((row) => [row.userId, row.role]));
  const spaceAccessByUser = new Map(spaceRows.map((row) => [row.userId, row.access]));
  const grantByUser = new Map(grantRows.map((row) => [row.userId, row.access]));
  return mentioned.filter((userId) => {
    const role = roleByUser.get(userId) as WorkspaceRole | undefined;
    if (!role) return false;
    const shim: Ctx = {
      userId,
      memberships: new Map([[workspaceId, role]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    return (
      pageAccessOf(shim, workspaceId, {
        space,
        memberAccess: spaceAccessByUser.get(userId) ?? null,
        inheritSpaceAccess: page.inheritSpaceAccess,
        grantAccess: grantByUser.get(userId) ?? null,
      }) !== "none"
    );
  });
}

export async function addPageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: PageCommentInput,
): Promise<PageCommentView> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const { s: space } = await loadSpace(ctx, workspaceId, spaceKey);
  const mentioned = await viewableMentions(
    workspaceId,
    space,
    page,
    (await parseMentions(input.bodyText, workspaceId)).filter((id) => id !== ctx.userId),
  );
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
  if (page.createdBy !== ctx.userId && !notified.has(page.createdBy)) {
    // Marked first, or the watcher loop below queues the same notification again.
    notified.add(page.createdBy);
    notices.push({ userId: page.createdBy, type: "page_commented" });
  }
  for (const userId of await pageWatcherIds(workspaceId, space, page)) {
    if (notified.has(userId)) continue;
    notified.add(userId);
    notices.push({ userId, type: "page_commented" });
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
  const { s: space } = await loadSpace(ctx, workspaceId, spaceKey);
  const current = await pageCommentInPage(page.id, commentId);
  if (current.authorId !== ctx.userId) throw new ForbiddenError("Only the author can edit this comment");
  const mentioned = (await parseMentions(input.bodyText, workspaceId)).filter((id) => id !== ctx.userId);
  const added = await db.transaction(async (tx) => {
    const scope = and(eq(mentions.sourceType, "page_comment"), eq(mentions.sourceId, commentId));
    const previous = (await tx.select({ userId: mentions.userId }).from(mentions).where(scope)).map((row) => row.userId);
    const diff = diffMentions(previous, mentioned);
    if (diff.removed.length > 0) await tx.delete(mentions).where(and(scope, inArray(mentions.userId, diff.removed)));
    let visibleAdded: string[] = [];
    if (diff.added.length > 0) {
      visibleAdded = await viewableMentions(workspaceId, space, page, diff.added, tx);
      if (visibleAdded.length > 0) {
        await tx
          .insert(mentions)
          .values(visibleAdded.map((userId) => ({ sourceType: "page_comment" as const, sourceId: commentId, userId })))
          .onConflictDoNothing();
      }
    }
    await tx
      .update(pageComments)
      .set({ bodyText: input.bodyText, bodyJson: input.bodyJson ?? { type: "doc" }, editedAt: now() })
      .where(eq(pageComments.id, commentId));
    return visibleAdded;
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

/** Add or remove the viewer's emoji reaction on one comment (same access as reading it). */
export async function togglePageCommentReaction(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  commentId: string,
  emoji: string,
): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  await pageCommentInPage(page.id, commentId);
  const key = and(
    eq(pageCommentReactions.commentId, commentId),
    eq(pageCommentReactions.userId, ctx.userId),
    eq(pageCommentReactions.emoji, emoji),
  );
  const existing = await db.select({ emoji: pageCommentReactions.emoji }).from(pageCommentReactions).where(key).limit(1);
  if (existing.length > 0) await db.delete(pageCommentReactions).where(key);
  else await db.insert(pageCommentReactions).values({ commentId, userId: ctx.userId, emoji }).onConflictDoNothing();
}
