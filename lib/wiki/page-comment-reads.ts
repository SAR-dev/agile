import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pageCommentReactions, pageComments } from "@/db/schema/wiki";
import type { Ctx } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { pageWithSpace } from "./shared";
import type { ClosedPageCommentPage, PageCommentPage, PageCommentView } from "./types";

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
  resolverId: string | null;
  resolverName: string | null;
  pinnedAt: Date | null;
  pinnerId: string | null;
  pinnerName: string | null;
  createdAt: Date;
  editedAt: Date | null;
};

const resolver = alias(users, "resolver");
const pinner = alias(users, "pinner");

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
    resolverId: resolver.id,
    resolverName: resolver.name,
    pinnedAt: pageComments.pinnedAt,
    pinnerId: pinner.id,
    pinnerName: pinner.name,
    createdAt: pageComments.createdAt,
    editedAt: pageComments.editedAt,
  };
}

/** Comment rows joined to their author and whoever closed or pinned them. */
function selectRows() {
  return db
    .select(commentRowFields())
    .from(pageComments)
    .innerJoin(users, eq(users.id, pageComments.authorId))
    .leftJoin(resolver, eq(resolver.id, pageComments.resolvedBy))
    .leftJoin(pinner, eq(pinner.id, pageComments.pinnedBy));
}

function anchorOf(anchorJson: Record<string, unknown> | null): PageCommentView["anchor"] {
  const anchor = anchorJson as { from?: number; to?: number; quote?: string } | null;
  return anchor && typeof anchor.from === "number" && typeof anchor.to === "number"
    ? { from: anchor.from, to: anchor.to, quote: anchor.quote ?? "" }
    : null;
}

function toCommentView(row: PageCommentRow): PageCommentView {
  return {
    id: row.id,
    parentCommentId: row.parentCommentId,
    authorId: row.authorId,
    author: row.name,
    authorAvatarUrl: avatarSrc(row.authorId, row.avatarKey),
    bodyText: row.bodyText,
    bodyJson: row.bodyJson,
    anchor: anchorOf(row.anchorJson),
    resolved: row.resolvedAt !== null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedBy: row.resolverId ? { id: row.resolverId, name: row.resolverName ?? "" } : null,
    pinnedAt: row.pinnedAt?.toISOString() ?? null,
    pinnedBy: row.pinnerId ? { id: row.pinnerId, name: row.pinnerName ?? "" } : null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    reactions: [],
    replies: [],
  };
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

export async function singlePageComment(commentId: string): Promise<PageCommentView | null> {
  const [row] = await selectRows().where(eq(pageComments.id, commentId)).limit(1);
  return row ? toCommentView(row) : null;
}

type ThreadState = "open" | "closed";
type PageOptions = { cursor?: string | null; limit?: number; commentId?: string };

/**
 * Which list a root belongs to; the pinned thread is in neither. Filtered here, not
 * in the UI, so pages and counts cover whole threads.
 */
function inState(state: ThreadState) {
  return and(state === "closed" ? isNotNull(pageComments.resolvedAt) : isNull(pageComments.resolvedAt), isNull(pageComments.pinnedAt));
}

function liveRootsOf(pageId: string) {
  return and(eq(pageComments.pageId, pageId), isNull(pageComments.parentCommentId), isNull(pageComments.deletedAt));
}

/** The live root thread holding a `?comment=` target, or null when either is gone or on another page. */
async function focusTarget(pageId: string, commentId: string): Promise<PageCommentRow | null> {
  if (!CURSOR_UUID.test(commentId)) return null;
  const [target] = await db
    .select({ id: pageComments.id, parentCommentId: pageComments.parentCommentId })
    .from(pageComments)
    .where(and(eq(pageComments.id, commentId), eq(pageComments.pageId, pageId), isNull(pageComments.deletedAt)))
    .limit(1);
  if (!target) return null;
  const [root] = await selectRows()
    .where(and(liveRootsOf(pageId), eq(pageComments.id, target.parentCommentId ?? target.id)))
    .limit(1);
  return root ?? null;
}

/**
 * One page of root comments in one state, newest first. Replies of the loaded roots come with them,
 * oldest first. `nextCursor` pages the earlier roots on demand. `commentId` deep-links: its thread is
 * included even when it falls outside the page. A target in a closed thread is only flagged
 * (`focus.closed`) on the open list; the closed list then includes it. The first open page also
 * carries the pinned thread; a target there is flagged `focus.pinned`.
 */
async function threadPage(
  ctx: Ctx,
  pageId: string,
  state: ThreadState,
  opts: PageOptions,
): Promise<ClosedPageCommentPage & { pinned: PageCommentView | null }> {
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? PAGE_COMMENTS_PAGE_SIZE), 1), 100);
  const after = opts.cursor ? decodeCommentCursor(opts.cursor) : null;
  const rows = await selectRows()
    .where(
      and(
        liveRootsOf(pageId),
        inState(state),
        after ? sql`(${pageComments.createdAt}, ${pageComments.id}) < (${after.c}::timestamptz, ${after.i}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(pageComments.createdAt), desc(pageComments.id))
    .limit(limit + 1);
  const hasMore = rows.length > limit;
  const rootRows = hasMore ? rows.slice(0, limit) : rows;
  // Taken before a focused thread is added, so the next page still starts where this one ended.
  const last = rootRows.at(-1);
  const [pinnedRow] =
    state === "open" && !after
      ? await selectRows()
          .where(and(liveRootsOf(pageId), isNotNull(pageComments.pinnedAt)))
          .limit(1)
      : [];

  let focus: PageCommentPage["focus"] = null;
  const target = opts.commentId ? await focusTarget(pageId, opts.commentId) : null;
  if (opts.commentId && target?.pinnedAt) {
    if (state === "open") focus = { rootId: target.id, commentId: opts.commentId, pinned: true };
  } else if (opts.commentId && target) {
    const closed = target.resolvedAt !== null;
    const listed = closed === (state === "closed");
    if (listed || closed) focus = { rootId: target.id, commentId: opts.commentId, ...(closed ? { closed } : {}) };
    if (listed && !rootRows.some((row) => row.id === target.id)) {
      rootRows.push(target);
      rootRows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
    }
  }

  const threadRows = pinnedRow ? [pinnedRow, ...rootRows] : rootRows;
  const rootIds = threadRows.map((row) => row.id);
  const replyRows =
    rootIds.length > 0
      ? await selectRows()
          .where(and(inArray(pageComments.parentCommentId, rootIds), isNull(pageComments.deletedAt)))
          .orderBy(asc(pageComments.createdAt), asc(pageComments.id))
      : [];

  const nodes = new Map([...threadRows, ...replyRows].map((row) => [row.id, toCommentView(row)]));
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
  const pinned = pinnedRow ? (nodes.get(pinnedRow.id) ?? null) : null;
  for (const root of pinned ? [pinned, ...roots] : roots) root.replies = repliesByParent.get(root.id) ?? [];

  const reactions = await loadPageCommentReactions([...nodes.keys()], ctx.userId);
  for (const [commentId, list] of reactions) {
    const node = nodes.get(commentId);
    if (node) node.reactions = list;
  }
  return { pinned, roots, nextCursor: hasMore && last ? encodeCommentCursor({ createdAt: last.createdAt, id: last.id }) : null, focus };
}

/** The default discussion: the pinned thread, open threads, and how many are closed. */
export async function listPageComments(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  opts: PageOptions = {},
): Promise<PageCommentPage> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const [threads, [counted], anchored] = await Promise.all([
    threadPage(ctx, page.id, "open", opts),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(pageComments)
      .where(and(liveRootsOf(page.id), inState("closed"))),
    db
      .select({ id: pageComments.id, anchorJson: pageComments.anchorJson })
      .from(pageComments)
      .where(and(liveRootsOf(page.id), inState("closed"), isNotNull(pageComments.anchorJson))),
  ]);
  const closedAnchors: PageCommentPage["closedAnchors"] = [];
  for (const row of anchored) {
    const anchor = anchorOf(row.anchorJson);
    if (anchor) closedAnchors.push({ id: row.id, anchor, resolved: true });
  }
  return { ...threads, closedCount: counted?.count ?? 0, closedAnchors };
}

/** Closed threads, paged on their own cursor and read only when asked for. */
export async function listClosedPageComments(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  opts: PageOptions = {},
): Promise<ClosedPageCommentPage> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const { pinned: _pinned, ...closed } = await threadPage(ctx, page.id, "closed", opts);
  return closed;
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
