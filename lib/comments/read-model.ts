import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { commentReactions, comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { listForComments } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { issueByKey } from "./shared";
import type { CommentFocus } from "./types";

export type { CommentFocus };

export type CommentNode = {
  id: string;
  issueId: string;
  parentId: string | null;
  author: { id: string; name: string; avatarUrl?: string | null };
  body: string;
  bodyJson: Record<string, unknown>;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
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
const REPLIES_PREVIEW = 2;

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

/** `at` is a fixed-width UTC instant, so string order is chronological order. */
function byAscending(a: Row, b: Row): number {
  return a.cursorAt.localeCompare(b.cursorAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const FIELDS = {
  id: comments.id,
  issueId: comments.issueId,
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
};
type ReactionMap = Map<string, Record<string, string[]>>;
type Row = {
  id: string;
  issueId: string;
  authorId: string;
  parentCommentId: string | null;
  bodyText: string;
  bodyJson: Record<string, unknown>;
  editedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  cursorAt: string;
  authorName: string;
  authorAvatarKey: string | null;
};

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
    issueId: row.issueId,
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
    reactions: deleted ? {} : (reactions.get(row.id) ?? {}),
    // A deleted comment is a tombstone: no body, reactions or files.
    attachments: deleted ? [] : (files.get(row.id) ?? []),
    replies: [],
  };
}

async function rootRows(issueId: string, cursor: Cursor | null, limit: number): Promise<Row[]> {
  return db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(and(eq(comments.issueId, issueId), isNull(comments.parentCommentId), olderThan(cursor)))
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(limit);
}

async function rootRow(issueId: string, rootId: string): Promise<Row | null> {
  const [row] = await db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(and(eq(comments.id, rootId), eq(comments.issueId, issueId), isNull(comments.parentCommentId)))
    .limit(1);
  return row ?? null;
}

async function replyRow(issueId: string, rootId: string, replyId: string): Promise<Row | null> {
  const [row] = await db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(and(eq(comments.id, replyId), eq(comments.issueId, issueId), eq(comments.parentCommentId, rootId)))
    .limit(1);
  return row ?? null;
}

/** Insert a deep-linked root in chronological position (roots are newest-first). */
function insertSorted(roots: Row[], row: Row): void {
  const index = roots.findIndex((root) => root.cursorAt < row.cursorAt || (root.cursorAt === row.cursorAt && root.id < row.id));
  if (index === -1) roots.push(row);
  else roots.splice(index, 0, row);
}

/** `db.execute` hands back pg's raw text for timestamptz, so all instants are ISO strings. */
type ThreadExtraRow = {
  root_id: string;
  reply_count: number;
  reply_id: string | null;
  reply_issue_id: string | null;
  reply_author_id: string | null;
  reply_body_text: string | null;
  reply_body_json: Record<string, unknown> | null;
  reply_edited_at: string | null;
  reply_deleted_at: string | null;
  reply_created_at: string | null;
  reply_cursor_at: string | null;
  reply_author_name: string | null;
  reply_author_avatar_key: string | null;
};

type ThreadExtra = { count: number; previews: Row[]; loaded: Row[] };

/** Fixed-width UTC instant used by cursor_at and the other raw timestamp columns. */
const RAW_AT = `YYYY-MM-DD"T"HH24:MI:SS.US"Z"`;

function previewFrom(row: ThreadExtraRow): Row | null {
  if (!row.reply_id || !row.reply_issue_id || !row.reply_author_id || !row.reply_created_at || !row.reply_cursor_at) return null;
  return {
    id: row.reply_id,
    issueId: row.reply_issue_id,
    authorId: row.reply_author_id,
    parentCommentId: row.root_id,
    bodyText: row.reply_body_text ?? "",
    bodyJson: row.reply_body_json ?? {},
    editedAt: row.reply_edited_at ? new Date(row.reply_edited_at) : null,
    deletedAt: row.reply_deleted_at ? new Date(row.reply_deleted_at) : null,
    createdAt: new Date(row.reply_created_at),
    cursorAt: row.reply_cursor_at,
    authorName: row.reply_author_name ?? "",
    authorAvatarKey: row.reply_author_avatar_key,
  };
}

/**
 * One round trip for every thread's reply count and latest `REPLIES_PREVIEW`
 * replies. LATERAL + the (parent, created_at, id) index keeps this bounded to
 * 2 rows per root even for a mega-thread; a window function over all replies
 * would scan the whole thread on every page.
 */
async function threadExtras(rootIds: string[]): Promise<Map<string, ThreadExtra>> {
  const extras = new Map<string, ThreadExtra>(rootIds.map((id) => [id, { count: 0, previews: [], loaded: [] }]));
  if (rootIds.length === 0) return extras;
  const values = sql.join(
    rootIds.map((id) => sql`(${id}::uuid)`),
    sql`, `,
  );
  const result = await db.execute<ThreadExtraRow>(sql`
    with roots(id) as (values ${values})
    select r.id as root_id, cnt.reply_count,
           p.id as reply_id, p.issue_id as reply_issue_id, p.author_id as reply_author_id,
           p.body_text as reply_body_text, p.body_json as reply_body_json,
           to_char(p.edited_at at time zone 'UTC', ${RAW_AT}) as reply_edited_at,
           to_char(p.deleted_at at time zone 'UTC', ${RAW_AT}) as reply_deleted_at,
           to_char(p.created_at at time zone 'UTC', ${RAW_AT}) as reply_created_at,
           to_char(p.created_at at time zone 'UTC', ${RAW_AT}) as reply_cursor_at,
           u.name as reply_author_name, u.avatar_key as reply_author_avatar_key
    from roots r
    cross join lateral (select count(*)::int as reply_count from comments x where x.parent_comment_id = r.id) cnt
    left join lateral (
      select c.* from comments c
      where c.parent_comment_id = r.id
      order by c.created_at desc, c.id desc
      limit ${REPLIES_PREVIEW}
    ) p on true
    left join users u on u.id = p.author_id
  `);
  for (const row of result.rows) {
    const extra = extras.get(row.root_id);
    if (!extra) continue;
    extra.count = row.reply_count;
    const preview = previewFrom(row);
    if (preview) extra.previews.push(preview);
  }
  for (const extra of extras.values()) {
    extra.previews.sort(byAscending);
    extra.loaded = [...extra.previews];
  }
  return extras;
}

export async function singleNode(commentId: string): Promise<CommentNode> {
  const rows = await db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(eq(comments.id, commentId))
    .limit(1);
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

export type CommentPage = {
  roots: CommentNode[];
  nextCursor: string | null;
  hasMore: boolean;
  /** Resolved `?comment=` target, so the client can expand and scroll to it. */
  focus: CommentFocus | null;
};

/**
 * One newest-first page of root threads (`COMMENTS_PAGE_SIZE` by default).
 * Each root carries its newest replies as a preview plus `replyCount` /
 * `repliesNextCursor` for loading the rest. `commentId` deep-links: the
 * target's root thread (and the target reply itself) are included even when
 * they fall outside the page, with `focus` telling the UI where to scroll.
 */
export async function listForIssuePage(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  opts: { cursor?: string | null; limit?: number; commentId?: string } = {},
): Promise<CommentPage> {
  const issue = await issueByKey(ctx, workspaceId, key, "issue:view");
  const limit = Math.min(Math.max(opts.limit ?? COMMENTS_PAGE_SIZE, 1), 100);
  const fetched = await rootRows(issue.id, decodeCursor(opts.cursor), limit + 1);
  const hasMore = fetched.length > limit;
  const roots = fetched.slice(0, limit);

  let focus: CommentFocus | null = null;
  let focusedReply: Row | null = null;
  if (opts.commentId) {
    const [target] = await db
      .select({ id: comments.id, parentCommentId: comments.parentCommentId })
      .from(comments)
      .where(and(eq(comments.id, opts.commentId), eq(comments.issueId, issue.id)))
      .limit(1);
    if (target) {
      const rootId = target.parentCommentId ?? target.id;
      focus = { rootId, commentId: target.id };
      if (!roots.some((row) => row.id === rootId)) {
        const extra = await rootRow(issue.id, rootId);
        if (extra) insertSorted(roots, extra);
      }
      if (target.parentCommentId) focusedReply = await replyRow(issue.id, rootId, target.id);
    }
  }

  const rootIds = roots.map((row) => row.id);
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

  const nodes = roots.map((row) => {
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
  });

  const last = fetched.slice(0, limit).at(-1);
  return {
    roots: nodes,
    nextCursor: hasMore && last ? encodeCursor({ at: last.cursorAt, id: last.id }) : null,
    hasMore,
    focus,
  };
}

/** One older chunk of a root's replies (ascending), for expanding long threads. */
export async function listRepliesPage(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  rootId: string,
  opts: { cursor?: string | null; limit?: number } = {},
): Promise<{ replies: CommentNode[]; nextCursor: string | null; hasMore: boolean }> {
  const issue = await issueByKey(ctx, workspaceId, key, "issue:view");
  const [root] = await db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.id, rootId), eq(comments.issueId, issue.id), isNull(comments.parentCommentId)))
    .limit(1);
  if (!root) throw new NotFoundError("Comment not found");
  const limit = Math.min(Math.max(opts.limit ?? REPLIES_PAGE_SIZE, 1), 100);
  const fetched = await db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(and(eq(comments.issueId, issue.id), eq(comments.parentCommentId, rootId), olderThan(decodeCursor(opts.cursor))))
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

/** Back-compat wrapper: the first page of roots (newest-first). */
export async function listForIssue(ctx: Ctx, workspaceId: string, key: string): Promise<CommentNode[]> {
  return (await listForIssuePage(ctx, workspaceId, key)).roots;
}
