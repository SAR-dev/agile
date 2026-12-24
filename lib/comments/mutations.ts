import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { commentReactions, comments } from "@/db/schema/comments";
import { mentions } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { ticketEvents, tickets, ticketWatchers } from "@/db/schema/tickets";
import { fireCommentAdded } from "@/lib/automations/triggers";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { normalizeReactionEmojis } from "@/lib/projects/reaction-emojis";
import { getByKey } from "@/lib/tickets/read-model";
import { projectViewerIds } from "@/lib/tickets/viewers";
import { now } from "@/lib/time";
import { diffMentions, parseMentions } from "./mentions";
import { type CommentNode, singleNode } from "./read-model";
import { checkCommentJson, hasCommentContent, plainTextFromCommentJson } from "./rich-text";
import type { CreateCommentInput, UpdateCommentInput } from "./schemas";
import { assertAuthor, commentInTicket, type Notice, notifyAll, ticketByKey } from "./shared";

const MAX_COMMENT_TEXT = 10000;

/**
 * Resolves the trusted body text for a write: when a rich document is
 * supplied it is validated against the comment subset and the stored text
 * is derived from it (the client's own copy is ignored); otherwise the
 * legacy plain-text body is used as-is.
 */
function resolveBody(input: { body: string; bodyJson?: Record<string, unknown> }): { bodyText: string; bodyJson: Record<string, unknown> } {
  if (input.bodyJson && Object.keys(input.bodyJson).length > 0) {
    if (checkCommentJson(input.bodyJson) || !hasCommentContent(input.bodyJson)) {
      throw new ValidationError({ key: "commentInvalidFormat" }, { body: "invalid" });
    }
    const bodyText = plainTextFromCommentJson(input.bodyJson);
    if (bodyText.length > MAX_COMMENT_TEXT) {
      throw new ValidationError({ key: "commentTooLong", values: { max: MAX_COMMENT_TEXT } }, { body: "tooLong" });
    }
    return { bodyText: bodyText === "" ? input.body : bodyText, bodyJson: input.bodyJson };
  }
  return { bodyText: input.body, bodyJson: {} };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const UNPINNED = { pinnedAt: null, pinnedBy: null };

/**
 * Closes or reopens a root thread and records who did it. A thread already in
 * the requested state is left alone: no event, and the original closer stays.
 * Closing also unpins, in the same statement and without a second event.
 */
async function setResolved(tx: Tx, actorId: string, ticketId: string, commentId: string, resolved: boolean): Promise<void> {
  const changed = await tx
    .update(comments)
    .set({ resolvedAt: resolved ? now() : null, resolvedBy: resolved ? actorId : null, ...(resolved ? UNPINNED : {}) })
    .where(
      and(eq(comments.id, commentId), isNull(comments.deletedAt), resolved ? isNull(comments.resolvedAt) : isNotNull(comments.resolvedAt)),
    )
    .returning({ id: comments.id });
  if (changed.length === 0) return;
  await tx
    .insert(ticketEvents)
    .values({ ticketId, actorId, type: resolved ? "comment_resolved" : "comment_reopened", payload: { commentId } });
}

export async function create(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: Omit<CreateCommentInput, "workspaceId" | "key">,
): Promise<CommentNode> {
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:comment");
  const resolved = resolveBody(input);
  const mentioned = (await parseMentions(resolved.bodyText, workspaceId)).filter((id) => id !== ctx.userId);
  const written = await db.transaction(async (tx) => {
    let parentAuthor: string | null = null;
    if (input.parentId) {
      const parent = await one(
        tx
          .select({ authorId: comments.authorId, resolvedAt: comments.resolvedAt })
          .from(comments)
          .where(
            and(
              eq(comments.id, input.parentId),
              eq(comments.ticketId, ticket.id),
              isNull(comments.parentCommentId),
              isNull(comments.deletedAt),
            ),
          )
          .limit(1)
          // Held until the reply commits, so a concurrent close cannot slip in between.
          .for("no key update"),
      );
      if (!parent) throw new ValidationError("Replies must target a top-level comment in this ticket", { parentId: "invalid" });
      parentAuthor = parent.authorId;
      // A reply must never land where nobody looks, so it reopens a closed thread.
      if (parent.resolvedAt) await setResolved(tx, ctx.userId, ticket.id, input.parentId, false);
    }
    const [row] = await tx
      .insert(comments)
      .values({
        ticketId: ticket.id,
        authorId: ctx.userId,
        parentCommentId: input.parentId ?? null,
        bodyText: resolved.bodyText,
        bodyJson: resolved.bodyJson,
      })
      .returning({ id: comments.id });
    if (!row) throw new NotFoundError("Comment could not be created");
    // Mentions must never notify users who cannot open the project:
    // filter through the same visibility rule auto-watch applies below.
    const visibleMentioned = mentioned.length > 0 ? await projectViewerIds(tx, workspaceId, ticket.projectId, mentioned) : [];
    if (visibleMentioned.length > 0) {
      await tx
        .insert(mentions)
        .values(visibleMentioned.map((userId) => ({ sourceType: "comment" as const, sourceId: row.id, userId })))
        .onConflictDoNothing();
    }
    // Auto-watch (F1): commenting subscribes the author, and every mentioned
    // user, to the ticket.
    // Only mentioned users who can open the project are subscribed.
    const mentionedWatchers = visibleMentioned;
    const autoWatch = [
      { userId: ctx.userId, reason: "commenter" as const },
      ...mentionedWatchers.filter((userId) => userId !== ctx.userId).map((userId) => ({ userId, reason: "mentioned" as const })),
    ];
    await tx
      .insert(ticketWatchers)
      .values(autoWatch.map((watcher) => ({ ticketId: ticket.id, userId: watcher.userId, reason: watcher.reason })))
      .onConflictDoNothing();
    const watchers = await tx.select({ userId: ticketWatchers.userId }).from(ticketWatchers).where(eq(ticketWatchers.ticketId, ticket.id));
    return { id: row.id, parentAuthor, watchers: watchers.map((watcher) => watcher.userId), mentioned: visibleMentioned };
  });

  const notified = new Set([ctx.userId, ...written.mentioned, ...(written.parentAuthor ? [written.parentAuthor] : [])]);
  const notices: Notice[] = written.mentioned.map((userId) => ({ userId, type: "mentioned" }));
  if (written.parentAuthor) notices.push({ userId: written.parentAuthor, type: "replied" });
  for (const userId of written.watchers) if (!notified.has(userId)) notices.push({ userId, type: "commented" });
  await notifyAll(workspaceId, ctx.userId, ticket.id, written.id, resolved.bodyText, notices);
  await fireCommentAdded(
    workspaceId,
    { ticketKey: key, commentId: written.id, authorId: ctx.userId },
    { text: resolved.bodyText, loadDetail: () => getByKey(ctx, workspaceId, key) },
  );
  return singleNode(written.id);
}

export async function update(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  commentId: string,
  input: Omit<UpdateCommentInput, "workspaceId" | "key" | "commentId">,
): Promise<CommentNode> {
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:view");
  const current = await commentInTicket(ticket.id, commentId);
  assertAuthor(ctx, workspaceId, current.authorId, "comment:edit");
  if (current.deletedAt) throw new NotFoundError("Comment not found");
  const resolved = resolveBody(input);
  const mentioned = (await parseMentions(resolved.bodyText, workspaceId)).filter((id) => id !== ctx.userId);
  const added = await db.transaction(async (tx) => {
    const scope = and(eq(mentions.sourceType, "comment"), eq(mentions.sourceId, commentId));
    const previous = (await tx.select({ userId: mentions.userId }).from(mentions).where(scope)).map((row) => row.userId);
    const diff = diffMentions(previous, mentioned);
    if (diff.removed.length > 0) await tx.delete(mentions).where(and(scope, inArray(mentions.userId, diff.removed)));
    let visibleAdded: string[] = [];
    if (diff.added.length > 0) {
      // Same visibility filter as create: mentioned users who cannot open
      // the project get neither a mention row nor a notification.
      const watchable = await projectViewerIds(tx, workspaceId, ticket.projectId, diff.added);
      visibleAdded = watchable;
      await tx
        .insert(mentions)
        .values(watchable.map((userId) => ({ sourceType: "comment" as const, sourceId: commentId, userId })))
        .onConflictDoNothing();
      // Auto-watch (F1): users newly mentioned by an edit start watching too.
      if (watchable.length > 0) {
        await tx
          .insert(ticketWatchers)
          .values(watchable.map((userId) => ({ ticketId: ticket.id, userId, reason: "mentioned" as const })))
          .onConflictDoNothing();
      }
    }
    await tx
      .update(comments)
      .set({ bodyText: resolved.bodyText, bodyJson: resolved.bodyJson, editedAt: now() })
      .where(eq(comments.id, commentId));
    return visibleAdded;
  });
  const notices: Notice[] = added.filter((id) => id !== ctx.userId).map((userId) => ({ userId, type: "mentioned" }));
  await notifyAll(workspaceId, ctx.userId, ticket.id, commentId, resolved.bodyText, notices);
  return singleNode(commentId);
}

export async function remove(ctx: Ctx, workspaceId: string, key: string, commentId: string): Promise<{ id: string }> {
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:view");
  const current = await commentInTicket(ticket.id, commentId);
  assertAuthor(ctx, workspaceId, current.authorId, "comment:delete");
  // The comment becomes a tombstone and its files go with it: soft-deleted rows
  // are no longer downloadable and the cleanup job removes their objects.
  await db.transaction(async (tx) => {
    const deletedAt = now();
    await tx
      .update(comments)
      .set({ deletedAt, bodyText: "", bodyJson: {}, ...UNPINNED })
      .where(and(eq(comments.id, commentId), isNull(comments.deletedAt)));
    await tx
      .update(attachments)
      .set({ deletedAt })
      .where(and(eq(attachments.commentId, commentId), isNull(attachments.deletedAt)));
  });
  return { id: commentId };
}

/** Close (`resolved`) or reopen a root thread: your own, or anyone's with `ticket:edit`. */
export async function resolve(ctx: Ctx, workspaceId: string, key: string, commentId: string, resolved: boolean): Promise<CommentNode> {
  // `ticket:comment` is a write action, so a read-scoped token stops here.
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:comment");
  const current = await commentInTicket(ticket.id, commentId);
  if (current.deletedAt) throw new NotFoundError("Comment not found");
  if (current.parentCommentId !== null) throw new ValidationError("Only top-level comments can be resolved");
  if (current.authorId !== ctx.userId) assertCan(ctx, "ticket:edit", { workspaceId, projectId: ticket.projectId });
  await db.transaction((tx) => setResolved(tx, ctx.userId, ticket.id, commentId, resolved));
  return singleNode(commentId);
}

/**
 * Pins a root comment as the ticket's summary, or unpins it. There is one pin per
 * ticket, so pinning another moves it and writes a single `comment_pinned`.
 * Asking for the current state changes nothing and keeps the original pinner.
 */
export async function pin(ctx: Ctx, workspaceId: string, key: string, commentId: string, pinned: boolean): Promise<CommentNode> {
  // `ticket:edit` is a write action, so a read-scoped token stops here.
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  await db.transaction(async (tx) => {
    // Serialises pins on this ticket: without it two of them would race for the unique index.
    // `no key update`, not `update`: replies and events reference the ticket row, and a
    // stronger lock would block them and could deadlock with a concurrent close.
    await tx.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, ticket.id)).for("no key update");
    // Locked too, so it cannot be closed or deleted between the checks and the pin.
    const target = await one(
      tx
        .select()
        .from(comments)
        .where(and(eq(comments.id, commentId), eq(comments.ticketId, ticket.id)))
        .limit(1)
        .for("no key update"),
    );
    if (!target || target.deletedAt) throw new NotFoundError("Comment not found");
    if (target.parentCommentId !== null) throw new ValidationError("Only top-level comments can be pinned");
    if (pinned && target.resolvedAt) throw new ValidationError({ key: "commentClosedCannotPin" });
    if ((target.pinnedAt !== null) === pinned) return;
    if (pinned) {
      await tx
        .update(comments)
        .set(UNPINNED)
        .where(and(eq(comments.ticketId, ticket.id), isNotNull(comments.pinnedAt)));
    }
    await tx
      .update(comments)
      .set(pinned ? { pinnedAt: now(), pinnedBy: ctx.userId } : UNPINNED)
      .where(eq(comments.id, commentId));
    await tx
      .insert(ticketEvents)
      .values({ ticketId: ticket.id, actorId: ctx.userId, type: pinned ? "comment_pinned" : "comment_unpinned", payload: { commentId } });
  });
  return singleNode(commentId);
}

export async function toggleReaction(ctx: Ctx, workspaceId: string, key: string, commentId: string, emoji: string): Promise<CommentNode> {
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:comment");
  const current = await commentInTicket(ticket.id, commentId);
  if (current.deletedAt) throw new NotFoundError("Comment not found");
  // Adding a reaction is limited to the project's configured set; removing
  // your own existing reaction always works, even if it left the set since.
  const [existingReaction] = await db
    .select({ commentId: commentReactions.commentId })
    .from(commentReactions)
    .where(and(eq(commentReactions.commentId, commentId), eq(commentReactions.userId, ctx.userId), eq(commentReactions.emoji, emoji)))
    .limit(1);
  if (!existingReaction) {
    const [project] = await db
      .select({ reactionEmojis: projects.reactionEmojis })
      .from(projects)
      .where(and(eq(projects.id, ticket.projectId), eq(projects.workspaceId, workspaceId)))
      .limit(1);
    if (!normalizeReactionEmojis(project?.reactionEmojis).includes(emoji)) {
      throw new ValidationError({ key: "reactionNotAvailable" }, { emoji: "invalid" });
    }
  }
  await db.transaction(async (tx) => {
    const scope = and(
      eq(commentReactions.commentId, commentId),
      eq(commentReactions.userId, ctx.userId),
      eq(commentReactions.emoji, emoji),
    );
    // Atomic toggle: the insert lands only for the first caller; a
    // concurrent double-click then deletes instead of hitting the PK.
    const [inserted] = await tx
      .insert(commentReactions)
      .values({ commentId, userId: ctx.userId, emoji })
      .onConflictDoNothing()
      .returning({ commentId: commentReactions.commentId });
    if (!inserted) await tx.delete(commentReactions).where(scope);
  });
  return singleNode(commentId);
}
