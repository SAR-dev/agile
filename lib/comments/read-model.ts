import { and, desc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { commentReactions, comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { listForComments } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { issueByKey } from "./shared";

export type CommentNode = {
  id: string;
  issueId: string;
  parentId: string | null;
  author: { id: string; name: string };
  body: string;
  bodyJson: Record<string, unknown>;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  reactions: Record<string, string[]>;
  /** Files linked to this comment; only populated by `listForIssue`. */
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

type Cursor = { createdAt: string; id: string };

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<Cursor>;
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string" || Number.isNaN(Date.parse(parsed.createdAt))) {
      throw new Error("bad cursor");
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    throw new ValidationError({ key: "invalidCursor" }, { cursor: "invalid" });
  }
}

function olderThan(cursor: Cursor | null) {
  if (!cursor) return undefined;
  const at = new Date(cursor.createdAt);
  return or(lt(comments.createdAt, at), and(eq(comments.createdAt, at), lt(comments.id, cursor.id)));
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
  authorName: users.name,
};
type ReactionMap = Map<string, Record<string, string[]>>;

type Row = Awaited<ReturnType<typeof rootRows>>[number];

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

function toNode(row: Row, reactions: ReactionMap): CommentNode {
  const deleted = row.deletedAt !== null;
  return {
    id: row.id,
    issueId: row.issueId,
    parentId: row.parentCommentId,
    author: { id: row.authorId, name: row.authorName || "Unknown" },
    body: deleted ? "" : row.bodyText,
    bodyJson: deleted ? {} : row.bodyJson,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    reactions: deleted ? {} : (reactions.get(row.id) ?? {}),
    replies: [],
  };
}

async function rootRows(issueId: string, cursor: Cursor | null, limit: number) {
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

/** Newest `REPLIES_PREVIEW` replies per root via a window function (bounded even for mega-threads). */
async function latestReplies(rootIds: string[]): Promise<Row[]> {
  if (rootIds.length === 0) return [];
  const ranked = db
    .select({
      ...FIELDS,
      rn: sql<number>`row_number() over (partition by ${comments.parentCommentId} order by ${comments.createdAt} desc, ${comments.id} desc)::int`.as(
        "rn",
      ),
    })
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(inArray(comments.parentCommentId, rootIds))
    .as("ranked_replies");
  const rows = await db.select().from(ranked).where(lte(ranked.rn, REPLIES_PREVIEW));
  return rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1));
}

async function replyCounts(rootIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (rootIds.length === 0) return map;
  const rows = await db
    .select({ parentId: comments.parentCommentId, count: sql<number>`count(*)::int` })
    .from(comments)
    .where(inArray(comments.parentCommentId, rootIds))
    .groupBy(comments.parentCommentId);
  for (const row of rows) if (row.parentId) map.set(row.parentId, row.count);
  return map;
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
  const node = toNode(row, await reactionsFor([commentId]));
  if (row.parentCommentId === null) {
    const [countRow] = await db.select({ count: sql<number>`count(*)::int` }).from(comments).where(eq(comments.parentCommentId, commentId));
    node.replyCount = countRow?.count ?? 0;
  } else {
    node.replyCount = 0;
  }
  return node;
}

export type CommentPage = { roots: CommentNode[]; nextCursor: string | null; hasMore: boolean };

async function attachFiles(ctx: Ctx, workspaceId: string, roots: CommentNode[]): Promise<void> {
  const ids: string[] = [];
  const walk = (nodes: CommentNode[]) => {
    for (const node of nodes) {
      ids.push(node.id);
      walk(node.replies);
    }
  };
  walk(roots);
  const grouped = await listForComments(ctx, workspaceId, ids);
  const attach = (nodes: CommentNode[]) => {
    for (const node of nodes) {
      node.attachments = grouped.get(node.id) ?? [];
      attach(node.replies);
    }
  };
  attach(roots);
}

/**
 * One newest-first page of root threads (`COMMENTS_PAGE_SIZE` by default).
 * Each root carries its newest replies as a preview plus `replyCount` /
 * `repliesNextCursor` for loading the rest. `commentId` deep-links: the
 * target's root thread is included even when it falls outside the page.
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

  // Deep-link target outside this page: include its root thread up front.
  if (opts.commentId) {
    const [target] = await db
      .select({ id: comments.id, parentCommentId: comments.parentCommentId })
      .from(comments)
      .where(and(eq(comments.id, opts.commentId), eq(comments.issueId, issue.id)))
      .limit(1);
    const rootId = target ? (target.parentCommentId ?? target.id) : null;
    if (rootId && !roots.some((row) => row.id === rootId)) {
      const extra = await rootRow(issue.id, rootId);
      if (extra) roots.unshift(extra);
    }
  }

  const rootIds = roots.map((row) => row.id);
  const [replyRows, counts, reactions] = await Promise.all([latestReplies(rootIds), replyCounts(rootIds), reactionsFor(rootIds)]);
  const replyReactions = await reactionsFor(replyRows.map((row) => row.id));
  const byParent = new Map<string, Row[]>();
  for (const row of replyRows) {
    const list = byParent.get(row.parentCommentId ?? "") ?? [];
    list.push(row);
    byParent.set(row.parentCommentId ?? "", list);
  }

  const nodes = roots.map((row) => {
    const node = toNode(row, reactions);
    const replies = (byParent.get(row.id) ?? []).map((reply) => {
      const child = toNode(reply, replyReactions);
      child.replyCount = 0;
      return child;
    });
    node.replies = replies;
    node.replyCount = counts.get(row.id) ?? 0;
    const oldest = replies[0];
    node.repliesNextCursor =
      node.replyCount > replies.length && oldest ? encodeCursor({ createdAt: oldest.createdAt, id: oldest.id }) : null;
    return node;
  });
  await attachFiles(ctx, workspaceId, nodes);

  const last = fetched.slice(0, limit).at(-1);
  return {
    roots: nodes,
    nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null,
    hasMore,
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
  const root = await rootRow(issue.id, rootId);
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
  const reactions = await reactionsFor(chunk.map((row) => row.id));
  const replies = chunk.map((row) => {
    const node = toNode(row, reactions);
    node.replyCount = 0;
    return node;
  });
  await attachFiles(ctx, workspaceId, replies);
  const oldest = chunk[0];
  return {
    replies,
    nextCursor: hasMore && oldest ? encodeCursor({ createdAt: oldest.createdAt.toISOString(), id: oldest.id }) : null,
    hasMore,
  };
}

/** Back-compat wrapper: the first page of roots (newest-first). */
export async function listForIssue(ctx: Ctx, workspaceId: string, key: string): Promise<CommentNode[]> {
  return (await listForIssuePage(ctx, workspaceId, key)).roots;
}
