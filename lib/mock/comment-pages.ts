import { COMMENTS, type CommentFixture } from "@/lib/mock/data/comments";
import type { ClosedCommentPage, Comment, CommentPage, CommentRepliesPage, Issue } from "@/lib/mock/types";

type FindIssue = (workspaceId: string, key: string) => Promise<Issue | undefined>;

// Comment pages mirror the real keyset cursor (opaque base64url `{at,id}`) and
// the 20 roots / 20 replies / latest-2 preview window of lib/comments/read-model.ts.
const COMMENTS_PAGE_SIZE = 20;
const REPLIES_PAGE_SIZE = 20;
const REPLIES_PREVIEW = 2;

type MockCursor = { at: string; id: string };

function encodeCommentCursor(cursor: MockCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

function decodeCommentCursor(raw: string | null | undefined): MockCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    return typeof parsed.at === "string" && typeof parsed.id === "string" ? { at: parsed.at, id: parsed.id } : null;
  } catch {
    return null;
  }
}

function tuple(comment: Comment): string {
  return `${comment.createdAt}|${comment.id}`;
}

function olderThan<T extends Comment>(items: T[], cursor: MockCursor | null): T[] {
  const bound = cursor ? `${cursor.at}|${cursor.id}` : null;
  return bound ? items.filter((item) => tuple(item) < bound) : items;
}

function descending(a: Comment, b: Comment): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

/** One root with its latest-2 preview, plus an optional deep-linked reply. */
function pageRoot(fixture: CommentFixture, focusReply?: Comment): Comment {
  const { workspaceId: _ws, issueId: _issue, ...comment } = fixture;
  const ordered = [...fixture.replies].sort((a, b) => -descending(a, b));
  const previews = ordered.slice(-REPLIES_PREVIEW);
  const loaded =
    focusReply && !previews.some((reply) => reply.id === focusReply.id)
      ? [focusReply, ...previews].sort((a, b) => -descending(a, b))
      : previews;
  const oldest = previews[0];
  return {
    ...comment,
    replies: loaded,
    replyCount: ordered.length,
    repliesNextCursor: ordered.length > previews.length && oldest ? encodeCommentCursor({ at: oldest.createdAt, id: oldest.id }) : null,
  };
}

async function issueComments(findIssue: FindIssue, workspaceId: string, issueKey: string): Promise<CommentFixture[] | undefined> {
  const issue = await findIssue(workspaceId, issueKey);
  if (!issue) return undefined;
  return COMMENTS.filter((item) => item.workspaceId === workspaceId && item.issueId === issue.id).sort(descending);
}

/** One page of the open or closed list; the pinned thread is in neither. Same focus rules as the read model. */
function commentThreadPage(
  fixtures: CommentFixture[],
  state: "open" | "closed",
  opts: { cursor?: string | null; commentId?: string | null },
): ClosedCommentPage {
  const listed = fixtures.filter((item) => !item.pinnedAt && Boolean(item.resolvedAt) === (state === "closed"));
  const fetched = olderThan(listed, decodeCommentCursor(opts.cursor)).slice(0, COMMENTS_PAGE_SIZE + 1);
  const hasMore = fetched.length > COMMENTS_PAGE_SIZE;
  const roots = fetched.slice(0, COMMENTS_PAGE_SIZE);
  // Taken before a focused thread is added, so the next page starts where this one ended.
  const last = roots.at(-1);

  let focus: CommentPage["focus"] = null;
  let focusReply: Comment | undefined;
  const holder = opts.commentId
    ? fixtures.find((item) => item.id === opts.commentId || item.replies.some((reply) => reply.id === opts.commentId))
    : undefined;
  if (holder && opts.commentId) {
    const target = { rootId: holder.id, commentId: opts.commentId };
    const closed = Boolean(holder.resolvedAt);
    if (holder.pinnedAt) {
      if (state === "open") focus = { ...target, pinned: true };
    } else if (closed === (state === "closed")) {
      focus = { ...target, ...(closed ? { closed } : {}) };
      focusReply = holder.replies.find((reply) => reply.id === opts.commentId);
      if (!roots.some((item) => item.id === holder.id)) {
        roots.push(holder);
        roots.sort(descending);
      }
    } else if (closed) {
      focus = { ...target, closed };
    }
  }
  return {
    roots: roots.map((item) => pageRoot(item, item.id === focus?.rootId ? focusReply : undefined)),
    nextCursor: hasMore && last ? encodeCommentCursor({ at: last.createdAt, id: last.id }) : null,
    hasMore,
    focus,
  };
}

/** The comment reads of `mockApi`; the issue lookup (with its demo aliases) is passed in. */
export const commentReads = (findIssue: FindIssue) => ({
  /**
   * The default discussion (mirrors `listCommentsPageAction`): newest-first open
   * roots with a keyset cursor, the pinned thread on the first page, and how many
   * threads are closed.
   */
  comments: async (
    workspaceId: string,
    issueKey: string,
    opts: { cursor?: string | null; commentId?: string | null } = {},
  ): Promise<CommentPage | undefined> => {
    const fixtures = await issueComments(findIssue, workspaceId, issueKey);
    if (!fixtures) return undefined;
    const pinned = decodeCommentCursor(opts.cursor) ? undefined : fixtures.find((item) => item.pinnedAt);
    const page = commentThreadPage(fixtures, "open", opts);
    return {
      ...page,
      pinned: pinned
        ? pageRoot(
            pinned,
            pinned.replies.find((reply) => reply.id === opts.commentId),
          )
        : null,
      closedCount: fixtures.filter((item) => item.resolvedAt).length,
    };
  },

  /** Closed threads on their own cursor (mirrors `listClosedCommentsPageAction`). */
  closedComments: async (
    workspaceId: string,
    issueKey: string,
    opts: { cursor?: string | null; commentId?: string | null } = {},
  ): Promise<ClosedCommentPage | undefined> => {
    const fixtures = await issueComments(findIssue, workspaceId, issueKey);
    return fixtures && commentThreadPage(fixtures, "closed", opts);
  },

  /** Older chunk of one root's replies, ascending (mirrors `listRepliesPageAction`). */
  commentReplies: async (
    workspaceId: string,
    issueKey: string,
    rootId: string,
    opts: { cursor?: string | null } = {},
  ): Promise<CommentRepliesPage | undefined> => {
    const issue = await findIssue(workspaceId, issueKey);
    const fixture = issue && COMMENTS.find((item) => item.workspaceId === workspaceId && item.issueId === issue.id && item.id === rootId);
    if (!fixture) return undefined;
    const rows = [...fixture.replies].sort(descending);
    const fetched = olderThan(rows, decodeCommentCursor(opts.cursor)).slice(0, REPLIES_PAGE_SIZE + 1);
    const hasMore = fetched.length > REPLIES_PAGE_SIZE;
    const chunk = fetched.slice(0, REPLIES_PAGE_SIZE).reverse();
    const oldest = chunk[0];
    return {
      replies: chunk,
      nextCursor: hasMore && oldest ? encodeCommentCursor({ at: oldest.createdAt, id: oldest.id }) : null,
      hasMore,
    };
  },
});
