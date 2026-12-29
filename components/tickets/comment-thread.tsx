"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { listClosedCommentsPageAction, listCommentsPageAction, listRepliesPageAction } from "@/app/actions/comments";
import { ClosedThreadsSummary } from "@/components/comments/closed-threads-summary";
import { CommentEmpty } from "@/components/comments/comment-empty";
import { PinnedComment } from "@/components/comments/pinned-comment";
import { newestFirst, useClosedThreads } from "@/components/comments/use-closed-threads";
import { InfoBox } from "@/components/system/info-box";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CommentNode } from "@/lib/comments/read-model";
import { commentDataFrom } from "@/lib/comments/to-data";
import type { CommentData, CommentFocus } from "@/lib/comments/types";
import { cn } from "@/lib/utils";
import { type ActivityEvent, ActivityLog, type LoadOlderActivity } from "./activity-log";
import { CommentComposer } from "./comment-composer";
import { CommentItem } from "./comment-item";
import { CommentMutationContext } from "./comment-mutation-context";
import type { MentionMember } from "./mention-popover";
import { unpinned, useThreadMoves } from "./use-thread-moves";

type CommentThreadProps = {
  comments: CommentData[];
  workspaceId: string;
  ticketKey: string;
  ticketId?: string;
  members?: MentionMember[];
  viewerId?: string;
  canModerate?: boolean;
  reactionEmojis?: readonly string[];
  /** Per-comment file limit from the admin upload settings (0 = unlimited). */
  maxFiles?: number;
  /** Cursor for loading older root threads beyond the initial page. */
  nextCursor?: string | null;
  /** Resolved `?comment=` permalink target to reveal on load. */
  focus?: CommentFocus | null;
  /** Closed root threads on the whole ticket. */
  closedCount?: number;
  /** The viewer may close and reopen their own threads. */
  canCloseOwn?: boolean;
  /** The viewer may close and reopen anyone's threads. */
  canCloseOthers?: boolean;
  /** The pinned summary thread, which is not in `comments`. */
  pinned?: CommentData | null;
  /** The viewer may pin and unpin. */
  canPin?: boolean;
  /** The viewer may write comments and replies (defaults to true for showcase/component use). */
  canComment?: boolean;
  className?: string;
};

function byCreatedAt(a: CommentData, b: CommentData): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

/**
 * Merge a refreshed root into the locally loaded copy by reply id: replies only
 * the client has (older pages, expanded threads) are kept, and the server's copy
 * wins for replies both sides have, so replies posted by others since the last
 * load show up instead of being hidden behind a longer local list.
 */
function mergeRoot(local: CommentData, server: CommentData): CommentData {
  const serverReplies = server.replies ?? [];
  const serverIds = new Set(serverReplies.map((reply) => reply.id));
  const localOnly = (local.replies ?? []).filter((reply) => !serverIds.has(reply.id));
  if (localOnly.length === 0) return server;
  return {
    ...server,
    replies: [...localOnly, ...serverReplies].sort(byCreatedAt),
    replyCount: Math.max(local.replyCount ?? 0, server.replyCount ?? 0),
    // null means "fully loaded" and must win over the server's preview cursor.
    repliesNextCursor: local.repliesNextCursor !== undefined ? local.repliesNextCursor : server.repliesNextCursor,
  };
}

/**
 * Composer plus the discussion list. Roots arrive newest-first in pages of
 * 20; older pages and older replies load one page on demand (like Jira) and
 * survive server refreshes (page-1 data merges over locally loaded pages).
 */
export function CommentThread({
  comments,
  workspaceId,
  ticketKey,
  ticketId,
  members = [],
  viewerId,
  canModerate = false,
  reactionEmojis,
  maxFiles = 0,
  nextCursor: initialCursor = null,
  focus = null,
  closedCount: initialClosedCount = 0,
  canCloseOwn = false,
  canCloseOthers = false,
  pinned: initialPinned = null,
  canPin = false,
  canComment = true,
  className,
}: CommentThreadProps) {
  const t = useTranslations("tickets");
  const tc = useTranslations("common");
  const terr = useTranslations("errors");
  const [roots, setRoots] = React.useState(comments);
  const [cursor, setCursor] = React.useState<string | null>(initialCursor);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const [expandedRoots, setExpandedRoots] = React.useState<ReadonlySet<string>>(new Set());
  const [loadingReplyRoots, setLoadingReplyRoots] = React.useState<ReadonlySet<string>>(new Set());
  const [prevComments, setPrevComments] = React.useState(comments);
  const [pinned, setPinned] = React.useState<CommentData | null>(initialPinned);
  const [prevPinned, setPrevPinned] = React.useState(initialPinned);
  const rootsRef = React.useRef(roots);
  rootsRef.current = roots;
  const scrolledFocusRef = React.useRef<CommentFocus | null>(null);
  const [closedCount, setClosedCount] = React.useState(initialClosedCount);
  React.useEffect(() => setClosedCount(initialClosedCount), [initialClosedCount]);
  const closed = useClosedThreads<CommentData>({
    fetchPage: ({ cursor: from, commentId }) =>
      listClosedCommentsPageAction({
        workspaceId,
        key: ticketKey,
        ...(from ? { cursor: from } : {}),
        ...(commentId ? { commentId } : {}),
      }),
    // A server refresh hands down a new `comments` array.
    revision: comments,
    merge: mergeRoot,
    // The server is the truth: a thread it lists as closed leaves the open list.
    onLoaded: (loaded) => {
      const ids = new Set(loaded.map((root) => root.id));
      setRoots((current) => (current.some((root) => ids.has(root.id)) ? current.filter((root) => !ids.has(root.id)) : current));
      setPinned((current) => (current && ids.has(current.id) ? null : current));
    },
    unexpectedMessage: terr("unexpected"),
  });
  if (comments !== prevComments || initialPinned !== prevPinned) {
    setPrevComments(comments);
    setPrevPinned(initialPinned);
    const local = pinned ? [pinned, ...roots] : roots;
    const merge = (server: CommentData) => {
      const known = local.find((root) => root.id === server.id);
      return known ? mergeRoot(known, server) : server;
    };
    const serverIds = new Set(comments.map((root) => root.id));
    if (initialPinned) serverIds.add(initialPinned.id);
    // The pinned thread is never also kept in the list, so it cannot show twice.
    setRoots(newestFirst([...comments.map(merge), ...roots.filter((root) => !serverIds.has(root.id))]));
    setPinned(initialPinned ? merge(initialPinned) : null);
  }

  // A permalink's root is in the server page (or, when closed, in the closed list
  // read below); expand it so an older focused reply is visible.
  React.useEffect(() => {
    if (focus) setExpandedRoots((current) => new Set(current).add(focus.rootId));
  }, [focus]);
  const closedFocusId = focus?.closed ? focus.commentId : null;
  const revealClosed = closed.reveal;
  React.useEffect(() => {
    if (closedFocusId) revealClosed(closedFocusId);
  }, [closedFocusId, revealClosed]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `closed.roots` is the trigger - a closed target renders only once it loads
  React.useEffect(() => {
    if (!focus || scrolledFocusRef.current?.commentId === focus.commentId || !expandedRoots.has(focus.rootId)) return;
    const element = document.getElementById(`comment-${focus.commentId}`);
    if (!element) return;
    element.scrollIntoView({ block: "center" });
    scrolledFocusRef.current = focus;
  }, [focus, expandedRoots, closed.roots]);

  const context = { workspaceId, ticketKey, ticketId, members, viewerId, reactionEmojis };

  const setClosedRoots = closed.setRoots;

  /** Patch one comment's mutable fields after a write, keeping loaded pages intact. */
  const patchComment = React.useCallback(
    (id: string, patch: Partial<CommentData>) => {
      const walk = (list: CommentData[]): CommentData[] => {
        let changed = false;
        const next = list.map((item) => {
          if (item.id === id) {
            changed = true;
            return { ...item, ...patch };
          }
          if (item.replies) {
            const replies = walk(item.replies);
            if (replies !== item.replies) {
              changed = true;
              return { ...item, replies };
            }
          }
          return item;
        });
        return changed ? next : list;
      };
      setRoots((current) => walk(current));
      setClosedRoots((current) => walk(current));
      setPinned((current) => (current ? (walk([current])[0] ?? current) : current));
    },
    [setClosedRoots],
  );

  const mutationApi = React.useMemo(
    () => ({
      applyNode: (node: CommentNode) => {
        const data = commentDataFrom(node, viewerId ?? "");
        patchComment(node.id, {
          body: data.body,
          bodyJson: data.bodyJson,
          editedAt: data.editedAt,
          deletedAt: data.deletedAt,
          reactions: data.reactions,
          // Only when present: an edit that adds images returns the full list.
          ...(node.attachments?.length ? { attachments: data.attachments } : {}),
        });
      },
      markDeleted: (id: string) => {
        const tombstone = { deletedAt: new Date().toISOString(), body: "", reactions: [] };
        patchComment(id, tombstone);
        // Deleting clears the pin: the tombstone and its replies go back into the list.
        if (pinned?.id === id) {
          setPinned(null);
          setRoots((current) => newestFirst([unpinned({ ...pinned, ...tombstone }), ...current.filter((root) => root.id !== id)]));
        }
      },
    }),
    [patchComment, pinned, viewerId],
  );

  const { movingId, toggleRef, moveToOpen, setResolved, setPin, refresh } = useThreadMoves({
    workspaceId,
    ticketKey,
    roots,
    setRoots,
    pinned,
    setPinned,
    closed,
    setClosedCount,
  });

  // Both handlers are upserts: the composer announces a comment as soon as it
  // exists and again once its files are linked (or after a retry).
  const handleCreatedTop = (node: CommentData) => {
    setRoots((current) =>
      current.some((root) => root.id === node.id)
        ? current.map((root) => (root.id === node.id ? { ...node, replies: root.replies, replyCount: root.replyCount } : root))
        : [node, ...current],
    );
  };

  const handleReplyCreated = (rootId: string, node: CommentData) => {
    const addReply = (root: CommentData): CommentData => {
      const replies = root.replies ?? [];
      if (replies.some((reply) => reply.id === node.id)) {
        return { ...root, replies: replies.map((reply) => (reply.id === node.id ? node : reply)) };
      }
      return { ...root, replies: [...replies, node], replyCount: (root.replyCount ?? 0) + 1 };
    };
    // The server reopened a closed thread along with the reply.
    const wasClosed = closed.roots.find((root) => root.id === rootId);
    if (wasClosed) {
      moveToOpen(addReply(wasClosed));
      refresh();
    } else if (pinned?.id === rootId) {
      setPinned((current) => (current?.id === rootId ? addReply(current) : current));
    } else {
      setRoots((current) => current.map((root) => (root.id === rootId ? addReply(root) : root)));
    }
    setExpandedRoots((current) => new Set(current).add(rootId));
  };

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      let next: string | null = cursor;
      // A page of only already-known roots (concurrent inserts shifting the
      // keyset window) must not leave the button looking stuck.
      for (let attempt = 0; attempt < 5 && next; attempt += 1) {
        const result = await listCommentsPageAction({ workspaceId, key: ticketKey, cursor: next });
        if (!result.ok) {
          toast.error(result.error.message);
          return;
        }
        const known = new Set(rootsRef.current.map((root) => root.id));
        const fresh = result.data.roots.filter((root) => !known.has(root.id));
        if (fresh.length > 0) {
          rootsRef.current = [...rootsRef.current, ...fresh];
          setRoots((current) => {
            const seen = new Set(current.map((root) => root.id));
            return newestFirst([...current, ...fresh.filter((root) => !seen.has(root.id))]);
          });
        }
        next = result.data.nextCursor;
        setCursor(next);
        setClosedCount(result.data.closedCount);
        if (fresh.length > 0) break;
      }
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setLoadingOlder(false);
    }
  };

  /** One page of older replies per interaction; never a 25-request chain. */
  const loadReplyPage = async (rootId: string) => {
    if (loadingReplyRoots.has(rootId)) return;
    const root = [...(pinned ? [pinned] : []), ...roots, ...closed.roots].find((item) => item.id === rootId);
    if (!root?.repliesNextCursor) return;
    setLoadingReplyRoots((current) => new Set(current).add(rootId));
    try {
      const result = await listRepliesPageAction({ workspaceId, key: ticketKey, rootId, cursor: root.repliesNextCursor });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      const prepend = (current: CommentData[]) =>
        current.map((item) =>
          item.id === rootId
            ? {
                ...item,
                replies: [
                  ...result.data.replies.filter((reply) => !(item.replies ?? []).some((loaded) => loaded.id === reply.id)),
                  ...(item.replies ?? []),
                ].sort(byCreatedAt),
                repliesNextCursor: result.data.nextCursor,
              }
            : item,
        );
      setRoots(prepend);
      setClosedRoots(prepend);
      setPinned((current) => (current ? (prepend([current])[0] ?? current) : current));
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setLoadingReplyRoots((current) => {
        const next = new Set(current);
        next.delete(rootId);
        return next;
      });
    }
  };

  const toggleReplies = (rootId: string) => {
    if (expandedRoots.has(rootId)) {
      setExpandedRoots((current) => {
        const next = new Set(current);
        next.delete(rootId);
        return next;
      });
      return;
    }
    setExpandedRoots((current) => new Set(current).add(rootId));
    void loadReplyPage(rootId);
  };

  const renderThread = (comment: CommentData) => {
    const mine = comment.author.id === viewerId;
    return (
      <CommentItem
        key={comment.id}
        comment={comment}
        {...context}
        viewerId={viewerId}
        canModerate={canModerate}
        canComment={canComment}
        canEdit={mine}
        canDelete={mine || canModerate}
        repliesExpanded={expandedRoots.has(comment.id)}
        repliesLoading={loadingReplyRoots.has(comment.id)}
        highlightCommentId={focus?.commentId ?? null}
        onToggleReplies={toggleReplies}
        onLoadOlderReplies={(rootId) => void loadReplyPage(rootId)}
        onReplyCreated={handleReplyCreated}
        onSetResolved={canCloseOthers || (mine && canCloseOwn) ? (rootId, resolved) => void setResolved(rootId, resolved) : undefined}
        onSetPinned={canPin ? (rootId, pin) => void setPin(rootId, pin) : undefined}
        resolving={movingId !== null}
      />
    );
  };

  // An older page or the closed list may still hold a copy of a thread pinned elsewhere.
  const listed = pinned ? roots.filter((root) => root.id !== pinned.id) : roots;
  const listedClosed = pinned ? closed.roots.filter((root) => root.id !== pinned.id) : closed.roots;

  return (
    <section data-slot="comment-thread" className={cn("flex flex-col gap-3", className)}>
      {canComment ? (
        <CommentComposer {...context} ticketId={ticketId} maxFiles={maxFiles} onCreated={handleCreatedTop} onSuccess={handleCreatedTop} />
      ) : (
        <InfoBox data-slot="read-only-comments">{tc("readOnlyReasonComments")}</InfoBox>
      )}
      {!pinned && listed.length === 0 && closedCount === 0 ? <CommentEmpty title={t("noComments")} /> : null}
      <CommentMutationContext.Provider value={mutationApi}>
        {pinned?.pinnedAt ? (
          <PinnedComment name={pinned.pinnedBy?.name} pinnedAt={pinned.pinnedAt}>
            {renderThread(pinned)}
          </PinnedComment>
        ) : null}
        {listed.length > 0 ? <div className="flex flex-col">{listed.map(renderThread)}</div> : null}
        {cursor ? (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={loadingOlder}
              aria-busy={loadingOlder || undefined}
              onClick={() => void loadOlder()}
            >
              {t("showOlderComments")}
            </Button>
          </div>
        ) : null}
        <ClosedThreadsSummary
          count={closedCount}
          open={closed.open}
          onToggle={closed.toggle}
          loading={closed.loading}
          hasMore={closed.hasMore}
          onLoadMore={closed.loadMore}
          toggleRef={toggleRef}
        >
          {listedClosed.map(renderThread)}
        </ClosedThreadsSummary>
      </CommentMutationContext.Provider>
    </section>
  );
}

type DiscussionTabsProps = {
  comments?: CommentData[];
  thread: {
    workspaceId: string;
    ticketKey: string;
    members?: MentionMember[];
    viewerId?: string;
    canModerate?: boolean;
    reactionEmojis?: readonly string[];
    maxFiles?: number;
    nextCursor?: string | null;
    focus?: CommentFocus | null;
    closedCount?: number;
    canCloseOwn?: boolean;
    canCloseOthers?: boolean;
    pinned?: CommentData | null;
    canPin?: boolean;
  };
  events: ActivityEvent[];
  /** Older history exists past `events`. */
  hasMoreEvents?: boolean;
  loadOlderEvents?: LoadOlderActivity;
};

/** Shared Comments / Activity tabs for the full page and the side panel. */
export function DiscussionTabs({ comments, thread, events, hasMoreEvents, loadOlderEvents }: DiscussionTabsProps) {
  const t = useTranslations("tickets");
  return (
    <Tabs defaultValue="comments">
      <TabsList>
        <TabsTrigger value="comments">{t("comments")}</TabsTrigger>
        <TabsTrigger value="activity">{t("activity")}</TabsTrigger>
      </TabsList>
      <TabsContent value="comments" className="pt-3">
        {comments ? (
          <CommentThread comments={comments} {...thread} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("commentsLoading")}</p>
        )}
      </TabsContent>
      <TabsContent value="activity" className="pt-3">
        <ActivityLog key={thread.ticketKey} events={events} hasMore={hasMoreEvents} loadOlder={loadOlderEvents} />
      </TabsContent>
    </Tabs>
  );
}
