import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { commentReactions, comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { issues, issueWatchers } from "@/db/schema/issues";
import { mentions } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { type AttachmentView, listForComments } from "@/lib/attachments/service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { diffMentions, parseMentions } from "./mentions";
import type { CreateCommentInput, UpdateCommentInput } from "./schemas";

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
type NoticeType = "mentioned" | "replied" | "commented";
type Notice = { userId: string; type: NoticeType };
const one = async <T>(q: Promise<T[]>): Promise<T | undefined> => (await q)[0];

async function issueByKey(ctx: Ctx, workspaceId: string, key: string, action: "issue:view" | "issue:comment") {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key);
  if (!match) throw new NotFoundError("Issue not found");
  const project = await one(
    db
      .select({ id: projects.id, workspaceId: projects.workspaceId })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, match[1] ?? "")))
      .limit(1),
  );
  if (!project) throw new NotFoundError("Issue not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId });
  const issue = await one(
    db
      .select({ id: issues.id })
      .from(issues)
      .where(and(eq(issues.projectId, project.id), eq(issues.number, Number(match[2] ?? "0")), isNull(issues.deletedAt)))
      .limit(1),
  );
  if (!issue) throw new NotFoundError("Issue not found");
  return issue;
}

async function commentInIssue(issueId: string, commentId: string) {
  const row = await one(
    db
      .select()
      .from(comments)
      .where(and(eq(comments.id, commentId), eq(comments.issueId, issueId)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Comment not found");
  return row;
}

/** comment:edit is member-allowed in can(), so ownership is enforced here as well. */
function assertAuthor(ctx: Ctx, workspaceId: string, authorId: string, action: "comment:edit" | "comment:delete"): void {
  assertCan(ctx, action, { workspaceId, ownerId: authorId });
  if (action === "comment:edit" && ctx.userId !== authorId && ctx.memberships.get(workspaceId) !== "owner") {
    throw new ForbiddenError("Forbidden");
  }
}

async function rowsForIssue(issueId: string) {
  return db
    .select(FIELDS)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(eq(comments.issueId, issueId))
    .orderBy(asc(comments.createdAt), asc(comments.id));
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

async function singleNode(commentId: string): Promise<CommentNode> {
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

async function notifyAll(workspaceId: string, actorId: string, issueId: string, commentId: string, body: string, notices: Notice[]) {
  await Promise.all(
    notices.map((notice) =>
      notifyUser({
        userId: notice.userId,
        workspaceId,
        actorId,
        type: notice.type,
        issueId,
        commentId,
        payload: { excerpt: body.slice(0, 200) },
      }),
    ),
  );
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

export async function create(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  input: Omit<CreateCommentInput, "workspaceId" | "key">,
): Promise<CommentNode> {
  const issue = await issueByKey(ctx, workspaceId, key, "issue:comment");
  const mentioned = (await parseMentions(input.body, workspaceId)).filter((id) => id !== ctx.userId);
  const written = await db.transaction(async (tx) => {
    let parentAuthor: string | null = null;
    if (input.parentId) {
      const parent = await one(
        tx
          .select({ authorId: comments.authorId })
          .from(comments)
          .where(
            and(
              eq(comments.id, input.parentId),
              eq(comments.issueId, issue.id),
              isNull(comments.parentCommentId),
              isNull(comments.deletedAt),
            ),
          )
          .limit(1),
      );
      if (!parent) throw new ValidationError("Replies must target a top-level comment in this issue", { parentId: "invalid" });
      parentAuthor = parent.authorId;
    }
    const [row] = await tx
      .insert(comments)
      .values({
        issueId: issue.id,
        authorId: ctx.userId,
        parentCommentId: input.parentId ?? null,
        bodyText: input.body,
        bodyJson: input.bodyJson ?? {},
      })
      .returning({ id: comments.id });
    if (!row) throw new NotFoundError("Comment could not be created");
    if (mentioned.length > 0) {
      await tx
        .insert(mentions)
        .values(mentioned.map((userId) => ({ sourceType: "comment" as const, sourceId: row.id, userId })))
        .onConflictDoNothing();
    }
    const watchers = await tx.select({ userId: issueWatchers.userId }).from(issueWatchers).where(eq(issueWatchers.issueId, issue.id));
    return { id: row.id, parentAuthor, watchers: watchers.map((watcher) => watcher.userId) };
  });

  const notified = new Set([ctx.userId, ...mentioned, ...(written.parentAuthor ? [written.parentAuthor] : [])]);
  const notices: Notice[] = mentioned.map((userId) => ({ userId, type: "mentioned" }));
  if (written.parentAuthor) notices.push({ userId: written.parentAuthor, type: "replied" });
  for (const userId of written.watchers) if (!notified.has(userId)) notices.push({ userId, type: "commented" });
  await notifyAll(workspaceId, ctx.userId, issue.id, written.id, input.body, notices);
  return singleNode(written.id);
}

export async function update(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  commentId: string,
  input: Omit<UpdateCommentInput, "workspaceId" | "key" | "commentId">,
): Promise<CommentNode> {
  const issue = await issueByKey(ctx, workspaceId, key, "issue:view");
  const current = await commentInIssue(issue.id, commentId);
  assertAuthor(ctx, workspaceId, current.authorId, "comment:edit");
  if (current.deletedAt) throw new NotFoundError("Comment not found");
  const mentioned = (await parseMentions(input.body, workspaceId)).filter((id) => id !== ctx.userId);
  const added = await db.transaction(async (tx) => {
    const scope = and(eq(mentions.sourceType, "comment"), eq(mentions.sourceId, commentId));
    const previous = (await tx.select({ userId: mentions.userId }).from(mentions).where(scope)).map((row) => row.userId);
    const diff = diffMentions(previous, mentioned);
    if (diff.removed.length > 0) await tx.delete(mentions).where(and(scope, inArray(mentions.userId, diff.removed)));
    if (diff.added.length > 0) {
      await tx
        .insert(mentions)
        .values(diff.added.map((userId) => ({ sourceType: "comment" as const, sourceId: commentId, userId })))
        .onConflictDoNothing();
    }
    await tx
      .update(comments)
      .set({ bodyText: input.body, bodyJson: input.bodyJson ?? {}, editedAt: now() })
      .where(eq(comments.id, commentId));
    return diff.added;
  });
  const notices: Notice[] = added.filter((id) => id !== ctx.userId).map((userId) => ({ userId, type: "mentioned" }));
  await notifyAll(workspaceId, ctx.userId, issue.id, commentId, input.body, notices);
  return singleNode(commentId);
}

export async function remove(ctx: Ctx, workspaceId: string, key: string, commentId: string): Promise<{ id: string }> {
  const issue = await issueByKey(ctx, workspaceId, key, "issue:view");
  const current = await commentInIssue(issue.id, commentId);
  assertAuthor(ctx, workspaceId, current.authorId, "comment:delete");
  await db
    .update(comments)
    .set({ deletedAt: now(), bodyText: "", bodyJson: {} })
    .where(and(eq(comments.id, commentId), isNull(comments.deletedAt)));
  return { id: commentId };
}

export async function toggleReaction(ctx: Ctx, workspaceId: string, key: string, commentId: string, emoji: string): Promise<CommentNode> {
  const issue = await issueByKey(ctx, workspaceId, key, "issue:comment");
  const current = await commentInIssue(issue.id, commentId);
  if (current.deletedAt) throw new NotFoundError("Comment not found");
  await db.transaction(async (tx) => {
    const scope = and(
      eq(commentReactions.commentId, commentId),
      eq(commentReactions.userId, ctx.userId),
      eq(commentReactions.emoji, emoji),
    );
    const existing = await one(tx.select({ commentId: commentReactions.commentId }).from(commentReactions).where(scope).limit(1));
    if (existing) await tx.delete(commentReactions).where(scope);
    else await tx.insert(commentReactions).values({ commentId, userId: ctx.userId, emoji });
  });
  return singleNode(commentId);
}
