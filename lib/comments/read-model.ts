import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { commentReactions, comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { listForComments } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { NotFoundError } from "@/lib/errors";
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
};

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

async function rowsForIssue(issueId: string) {
  // Latest 500 comments (tombstones included), returned oldest-first:
  // thread rendering needs chronological order, payload stays bounded.
  const rows = await db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(eq(comments.issueId, issueId))
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(500);
  return rows.reverse();
}
type Row = Awaited<ReturnType<typeof rowsForIssue>>[number];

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

function buildTree(rows: Row[], reactions: ReactionMap): CommentNode[] {
  const nodes = new Map(rows.map((row) => [row.id, toNode(row, reactions)]));
  const roots: CommentNode[] = [];
  for (const row of rows) {
    const node = nodes.get(row.id);
    if (!node) continue;
    const parent = row.parentCommentId ? nodes.get(row.parentCommentId) : undefined;
    if (parent && parent.parentId === null) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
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
  return toNode(row, await reactionsFor([commentId]));
}

export async function listForIssue(ctx: Ctx, workspaceId: string, key: string): Promise<CommentNode[]> {
  const issue = await issueByKey(ctx, workspaceId, key, "issue:view");
  const rows = await rowsForIssue(issue.id);
  const tree = buildTree(rows, await reactionsFor(rows.map((row) => row.id)));

  // Files uploaded to a comment live under `commentId`, so an issue-level attachment
  // list never returns them; attach them here or they are invisible everywhere.
  const ids: string[] = [];
  const walk = (nodes: CommentNode[]) => {
    for (const node of nodes) {
      ids.push(node.id);
      walk(node.replies);
    }
  };
  walk(tree);
  const grouped = await listForComments(ctx, workspaceId, ids);
  const attach = (nodes: CommentNode[]) => {
    for (const node of nodes) {
      node.attachments = grouped.get(node.id) ?? [];
      attach(node.replies);
    }
  };
  attach(tree);
  return tree;
}
