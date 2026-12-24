import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { commentReactions, comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { listForComments } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { ticketByKey } from "./shared";
import { byAscending, type Row, threadExtras } from "./thread-extras";
import type { CommentFocus } from "./types";

export type { CommentFocus };

export type CommentNode = {
  id: string;
  ticketId: string;
  parentId: string | null;
  author: { id: string; name: string; avatarUrl?: string | null };
  body: string;
  bodyJson: Record<string, unknown>;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  /** Set on a closed root thread. */
  resolvedAt: string | null;
  resolvedBy: { id: string; name: string } | null;
  /** Set on the root thread pinned as the ticket's summary. */
  pinnedAt: string | null;
  pinnedBy: { id: string; name: string } | null;
  reactions: Record<string, string[]>;
  /** Files linked to this comment. */
  attachments?: AttachmentView[];
  replies: CommentNode[];
  /** Total replies under a root (including tombstones); roots only. */
  replyCount?: number;
  /** Cursor for fetching older replies beyond the loaded preview, if any. */
  repliesNextCursor?: string | null;
};

export const COMMENTS_PAGE_SIZE = 20;
export const REPLIES_PAGE_SIZE = 20;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Cursor instants carry Postgres' microsecond precision, never JS' truncated ms ISO. */
const CURSOR_AT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const CURSOR_AT = sql<string>`to_char(${comments.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

type Cursor = { at: string; id: string };

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

/** Shape-checks an opaque cursor: a bad one is a validation error, never a uuid cast failure. */
function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    if (typeof parsed.at !== "string" || !CURSOR_AT_RE.test(parsed.at) || Number.isNaN(Date.parse(parsed.at))) {
      throw new Error("bad cursor");
    }
    if (typeof parsed.id !== "string" || !UUID_RE.test(parsed.id)) throw new Error("bad cursor");
    return { at: parsed.at, id: parsed.id };
  } catch {
    throw new ValidationError({ key: "invalidCursor" }, { cursor: "invalid" });
  }
}

/** Keyset predicate on the same tuple the ORDER BY uses; both are microsecond-exact. */
function olderThan(cursor: Cursor | null) {
  if (!cursor) return undefined;
  return sql`(${comments.createdAt}, ${comments.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`;
}

const resolver = alias(users, "resolver");
const pinner = alias(users, "pinner");

const FIELDS = {
  id: comments.id,
  ticketId: comments.ticketId,
  authorId: comments.authorId,
  parentCommentId: comments.parentCommentId,
  bodyText: comments.bodyText,
  bodyJson: comments.bodyJson,
  editedAt: comments.editedAt,
  deletedAt: comments.deletedAt,
  createdAt: comments.createdAt,
  cursorAt: CURSOR_AT,
  authorName: users.name,
  authorAvatarKey: users.avatarKey,
  resolvedAt: comments.resolvedAt,
  resolverId: resolver.id,
  resolverName: resolver.name,
  pinnedAt: comments.pinnedAt,
  pinnerId: pinner.id,
  pinnerName: pinner.name,
};
type ReactionMap = Map<string, Record<string, string[]>>;
/** Comment rows joined to their author and whoever closed or pinned them. */
function selectRows() {
  return db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .leftJoin(resolver, eq(comments.resolvedBy, resolver.id))
    .leftJoin(pinner, eq(comments.pinnedBy, pinner.id));
}

async function reactionsFor(ids: string[]): Promise<ReactionMap> {
  const map: ReactionMap = new Map();
  if (ids.length === 0) return map;
  const rows = await db.select().from(commentReactions).where(inArray(commentReactions.commentId, ids));
  for (const row of rows) {
    const record = map.get(row.commentId) ?? {};
    const usersForEmoji = record[row.emoji] ?? [];
    usersForEmoji.push(row.userId);
    record[row.emoji] = usersForEmoji;
    map.set(row.commentId, record);
  }
  return map;
}

function toNode(row: Row, reactions: ReactionMap, files: Map<string, AttachmentView[]>): CommentNode {
  const deleted = row.deletedAt !== null;
  return {
    id: row.id,
    ticketId: row.ticketId,
    parentId: row.parentCommentId,
    author: {
      id: row.authorId,
      name: row.authorName || "Unknown",
      avatarUrl: avatarUrlFor({ id: row.authorId, avatarKey: row.authorAvatarKey }),
    },
    body: deleted ? "" : row.bodyText,
    bodyJson: deleted ? {} : row.bodyJson,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedBy: row.resolverId ? { id: row.resolverId, name: row.resolverName || "Unknown" } : null,
    pinnedAt: row.pinnedAt?.toISOString() ?? null,
    pinnedBy: row.pinnerId ? { id: row.pinnerId, name: row.pinnerName || "Unknown" } : null,
    reactions: deleted ? {} : (reactions.get(row.id) ?? {}),
    // A deleted comment is a tombstone: no body, reactions or files.
    attachments: deleted ? [] : (files.get(row.id) ?? []),
    replies: [],
  };
}

type ThreadState = "open" | "closed";

/**
 * Which list a root belongs to; the pinned thread is in neither. Filtered here, not
 * in the UI, so pages and counts cover whole threads.
 */
function inState(state: ThreadState) {
  return and(state === "closed" ? isNotNull(comments.resolvedAt) : isNull(comments.resolvedAt), isNull(comments.pinnedAt));
}

async function pinnedRow(ticketId: string): Promise<Row | null> {
  const [row] = await selectRows()
    .where(and(eq(comments.ticketId, ticketId), isNotNull(comments.pinnedAt), isNull(comments.deletedAt)))
    .limit(1);
  return row ?? null;
}

async function rootRows(ticketId: string, state: ThreadState, cursor: Cursor | null, limit: number): Promise<Row[]> {
  return selectRows()
    .where(and(eq(comments.ticketId, ticketId), isNull(comments.parentCommentId), inState(state), olderThan(cursor)))
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(limit);
}

async function rootRow(ticketId: string, rootId: string): Promise<Row | null> {
  const [row] = await selectRows()
    .where(and(eq(comments.id, rootId), eq(comments.ticketId, ticketId), isNull(comments.parentCommentId)))
    .limit(1);
  return row ?? null;
}

async function replyRow(ticketId: string, rootId: string, replyId: string): Promise<Row | null> {
  const [row] = await selectRows()
    .where(and(eq(comments.id, replyId), eq(comments.ticketId, ticketId), eq(comments.parentCommentId, rootId)))
    .limit(1);
  return row ?? null;
}

/** Insert a deep-linked root in chronological position (roots are newest-first). */
function insertSorted(roots: Row[], row: Row): void {
  const index = roots.findIndex((root) => root.cursorAt < row.cursorAt || (root.cursorAt === row.cursorAt && root.id < row.id));
  if (index === -1) roots.push(row);
  else roots.splice(index, 0, row);
}

export async function singleNode(commentId: string): Promise<CommentNode> {
  const rows = await selectRows().where(eq(comments.id, commentId)).limit(1);
  const row = rows[0];
  if (!row) throw new NotFoundError("Comment not found");
  const node = toNode(row, await reactionsFor([commentId]), new Map());
  if (row.parentCommentId === null) {
    const [countRow] = await db.select({ count: sql<number>`count(*)::int` }).from(comments).where(eq(comments.parentCommentId, commentId));
    node.replyCount = countRow?.count ?? 0;
  } else {
    node.replyCount = 0;
  }
  return node;
}

export type ClosedCommentPage = {
  roots: CommentNode[];
  nextCursor: string | null;
  hasMore: boolean;
  /** Resolved `?comment=` target, so the client can expand and scroll to it. */
  focus: CommentFocus | null;
};

export type CommentPage = ClosedCommentPage & {
  /** The pinned summary thread, on the first page only; it is in neither list. */
  pinned: CommentNode | null;
  /** Closed root threads on the whole ticket, not just the loaded ones. */
  closedCount: number;
};

type PageOptions = { cursor?: string | null; limit?: number; commentId?: string };

/**
 * One newest-first page of root threads in one state (`COMMENTS_PAGE_SIZE` by default).
 * Each root carries its newest replies as a preview plus `replyCount` /
 * `repliesNextCursor` for loading the rest. `commentId` deep-links: the
 * target's root thread (and the target reply itself) are included even when
 * they fall outside the page, with `focus` telling the UI where to scroll.
 * A target in a closed thread is only flagged (`focus.closed`) on the open
 * list; the closed list then includes it. The first open page also carries the
 * pinned thread; a target there is flagged `focus.pinned`.
 */
async function threadPage(
  ctx: Ctx,
  workspaceId: string,
  ticketId: string,
  state: ThreadState,
  opts: PageOptions,
): Promise<Omit<CommentPage, "closedCount">> {
  const limit = Math.min(Math.max(opts.limit ?? COMMENTS_PAGE_SIZE, 1), 100);
  const fetched = await rootRows(ticketId, state, decodeCursor(opts.cursor), limit + 1);
  const hasMore = fetched.length > limit;
  const roots = fetched.slice(0, limit);
  const pinned = state === "open" && !opts.cursor ? await pinnedRow(ticketId) : null;

  let focus: CommentFocus | null = null;
  let focusedReply: Row | null = null;
  if (opts.commentId) {
    const [target] = await db
      .select({ id: comments.id, parentCommentId: comments.parentCommentId })
      .from(comments)
      .where(and(eq(comments.id, opts.commentId), eq(comments.ticketId, ticketId)))
      .limit(1);
    const rootId = target ? (target.parentCommentId ?? target.id) : null;
    const root = rootId ? (roots.find((row) => row.id === rootId) ?? (await rootRow(ticketId, rootId))) : null;
    if (target && root?.pinnedAt) {
      if (state === "open") {
        focus = { rootId: root.id, commentId: target.id, pinned: true };
        if (target.parentCommentId) focusedReply = await replyRow(ticketId, root.id, target.id);
      }
    } else if (target && root) {
      const closed = root.resolvedAt !== null;
      if (closed === (state === "closed")) {
        focus = { rootId: root.id, commentId: target.id, ...(closed ? { closed } : {}) };
        if (!roots.some((row) => row.id === root.id)) insertSorted(roots, root);
        if (target.parentCommentId) focusedReply = await replyRow(ticketId, root.id, target.id);
      } else if (closed) {
        focus = { rootId: root.id, commentId: target.id, closed };
      }
    }
  }

  const rootIds = [...(pinned ? [pinned] : []), ...roots].map((row) => row.id);
  const extras = await threadExtras(rootIds);
  if (focusedReply) {
    const extra = extras.get(focusedReply.parentCommentId ?? "");
    if (extra && !extra.loaded.some((row) => row.id === focusedReply?.id)) {
      extra.loaded.push(focusedReply);
      extra.loaded.sort(byAscending);
    }
  }
  const ids = [...rootIds, ...[...extras.values()].flatMap((extra) => extra.loaded.map((row) => row.id))];
  const [reactions, files] = await Promise.all([reactionsFor(ids), listForComments(ctx, workspaceId, ids)]);

  const threadNode = (row: Row): CommentNode => {
    const node = toNode(row, reactions, files);
    const extra = extras.get(row.id) ?? { count: 0, previews: [], loaded: [] };
    node.replies = extra.loaded.map((reply) => {
      const child = toNode(reply, reactions, files);
      child.replyCount = 0;
      return child;
    });
    node.replyCount = extra.count;
    // The cursor belongs to the preview boundary, not to an injected focus
    // reply: otherwise older replies between the two would be skipped.
    const oldest = extra.previews[0];
    node.repliesNextCursor = extra.count > extra.previews.length && oldest ? encodeCursor({ at: oldest.cursorAt, id: oldest.id }) : null;
    return node;
  };

  const last = fetched.slice(0, limit).at(-1);
  return {
    pinned: pinned ? threadNode(pinned) : null,
    roots: roots.map(threadNode),
    nextCursor: hasMore && last ? encodeCursor({ at: last.cursorAt, id: last.id }) : null,
    hasMore,
    focus,
  };
}

async function closedCount(ticketId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(comments)
    .where(and(eq(comments.ticketId, ticketId), isNull(comments.parentCommentId), inState("closed")));
  return row?.count ?? 0;
}

/** The default discussion: the pinned thread, open threads, and how many are closed. */
export async function listForTicketPage(ctx: Ctx, workspaceId: string, key: string, opts: PageOptions = {}): Promise<CommentPage> {
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:view");
  const [page, closed] = await Promise.all([threadPage(ctx, workspaceId, ticket.id, "open", opts), closedCount(ticket.id)]);
  return { ...page, closedCount: closed };
}

/** Closed threads, paged on their own cursor and read only when asked for. */
export async function listClosedForTicketPage(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  opts: PageOptions = {},
): Promise<ClosedCommentPage> {
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:view");
  const { pinned: _pinned, ...page } = await threadPage(ctx, workspaceId, ticket.id, "closed", opts);
  return page;
}

/** One older chunk of a root's replies (ascending), for expanding long threads. */
export async function listRepliesPage(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  rootId: string,
  opts: { cursor?: string | null; limit?: number } = {},
): Promise<{ replies: CommentNode[]; nextCursor: string | null; hasMore: boolean }> {
  const ticket = await ticketByKey(ctx, workspaceId, key, "ticket:view");
  const [root] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.id, rootId), eq(comments.ticketId, ticket.id), isNull(comments.parentCommentId)))
    .limit(1);
  if (!root) throw new NotFoundError("Comment not found");
  const limit = Math.min(Math.max(opts.limit ?? REPLIES_PAGE_SIZE, 1), 100);
  const fetched = await selectRows()
    .where(and(eq(comments.ticketId, ticket.id), eq(comments.parentCommentId, rootId), olderThan(decodeCursor(opts.cursor))))
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(limit + 1);
  const hasMore = fetched.length > limit;
  const chunk = fetched.slice(0, limit).reverse();
  const [reactions, files] = await Promise.all([
    reactionsFor(chunk.map((row) => row.id)),
    listForComments(
      ctx,
      workspaceId,
      chunk.map((row) => row.id),
    ),
  ]);
  const replies = chunk.map((row) => {
    const node = toNode(row, reactions, files);
    node.replyCount = 0;
    return node;
  });
  const oldest = chunk[0];
  return {
    replies,
    nextCursor: hasMore && oldest ? encodeCursor({ at: oldest.cursorAt, id: oldest.id }) : null,
    hasMore,
  };
}

/** Back-compat wrapper: the first page of open, unpinned roots (newest-first). */
export async function listForTicket(ctx: Ctx, workspaceId: string, key: string): Promise<CommentNode[]> {
  return (await listForTicketPage(ctx, workspaceId, key)).roots;
}
