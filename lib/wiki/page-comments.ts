import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { mentions } from "@/db/schema/notifications";
import { pageCommentReactions, pageComments, pagePermissions, pages, spaceMembers } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { diffMentions, parseMentions } from "@/lib/comments/mentions";
import { one } from "@/lib/db/one";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, type SpaceAccess, type WorkspaceRole } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { singlePageComment } from "./page-comment-reads";
import type { PageCommentInput } from "./schemas";
import { loadSpace, pageAccessOf, pageWithSpace, spaceByKey } from "./shared";
import type { PageCommentView } from "./types";
import { pageWatcherIds } from "./watch";

export { listClosedPageComments, listPageComments, PAGE_COMMENTS_PAGE_SIZE } from "./page-comment-reads";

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

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Subset of mentioned users who can actually view this page. Mentions must
 * never notify (or email excerpts to) users without page access, mirroring
 * the project-visibility filter on ticket comments.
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

const UNPINNED = { pinnedAt: null, pinnedBy: null };

/** A thread already in the requested state is left alone, so the original closer stays on record. Closing also unpins. */
async function setPageThreadResolved(executor: Executor, actorId: string, commentId: string, resolved: boolean): Promise<void> {
  await executor
    .update(pageComments)
    .set({ resolvedAt: resolved ? now() : null, resolvedBy: resolved ? actorId : null, ...(resolved ? UNPINNED : {}) })
    .where(and(eq(pageComments.id, commentId), resolved ? isNull(pageComments.resolvedAt) : isNotNull(pageComments.resolvedAt)));
}

export async function addPageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: PageCommentInput,
): Promise<PageCommentView> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  // Commenting writes (and a reply can reopen a thread), so a read-scoped token is refused.
  assertCan(ctx, "comment:create", { workspaceId });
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
          .select({ authorId: pageComments.authorId, resolvedAt: pageComments.resolvedAt })
          .from(pageComments)
          .where(
            and(
              eq(pageComments.id, input.parentCommentId),
              eq(pageComments.pageId, page.id),
              isNull(pageComments.parentCommentId),
              isNull(pageComments.deletedAt),
            ),
          )
          .limit(1)
          // Held until the reply commits, so a concurrent close cannot slip in between.
          .for("no key update"),
      );
      if (!parent) throw new ValidationError("Replies must target a top-level comment on this page", { parentCommentId: "invalid" });
      parentAuthor = parent.authorId;
      // A reply must never land where nobody looks, so it reopens a closed thread.
      if (parent.resolvedAt) await setPageThreadResolved(tx, ctx.userId, input.parentCommentId, false);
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
  await db
    .update(pageComments)
    .set({ deletedAt: now(), ...UNPINNED })
    .where(eq(pageComments.id, commentId));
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
  // `page:view` is a read action; this keeps read-scoped tokens from closing threads.
  assertCan(ctx, "comment:create", { workspaceId });
  const current = await pageCommentInPage(page.id, commentId);
  if (current.parentCommentId !== null) throw new ValidationError("Only top-level comments can be resolved");
  if (current.authorId !== ctx.userId) await spaceByKey(ctx, workspaceId, spaceKey, "space:access");
  await setPageThreadResolved(db, ctx.userId, commentId, resolved);
}

/**
 * Pins a root comment as the page's summary, or unpins it (space admins). There is
 * one pin per page, so pinning another moves it. Asking for the current state
 * changes nothing and keeps the original pinner.
 */
export async function pinPageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  commentId: string,
  pinned: boolean,
): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  // `page:view` is a read action; this keeps read-scoped tokens from pinning.
  assertCan(ctx, "comment:create", { workspaceId });
  await spaceByKey(ctx, workspaceId, spaceKey, "space:access");
  await db.transaction(async (tx) => {
    // Serialises pins on this page: without it two of them would race for the unique index.
    await tx.select({ id: pages.id }).from(pages).where(eq(pages.id, page.id)).for("no key update");
    // Locked too, so it cannot be closed or deleted between the checks and the pin.
    const target = await one(
      tx
        .select()
        .from(pageComments)
        .where(and(eq(pageComments.id, commentId), eq(pageComments.pageId, page.id), isNull(pageComments.deletedAt)))
        .limit(1)
        .for("no key update"),
    );
    if (!target) throw new NotFoundError("Comment not found");
    if (target.parentCommentId !== null) throw new ValidationError("Only top-level comments can be pinned");
    if (pinned && target.resolvedAt) throw new ValidationError({ key: "commentClosedCannotPin" });
    if ((target.pinnedAt !== null) === pinned) return;
    if (pinned) {
      await tx
        .update(pageComments)
        .set(UNPINNED)
        .where(and(eq(pageComments.pageId, page.id), isNotNull(pageComments.pinnedAt)));
    }
    await tx
      .update(pageComments)
      .set(pinned ? { pinnedAt: now(), pinnedBy: ctx.userId } : UNPINNED)
      .where(eq(pageComments.id, commentId));
  });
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
