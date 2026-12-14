"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { listCommentsPageAction, listRepliesPageAction } from "@/app/actions/comments";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CommentData } from "@/lib/comments/types";
import { cn } from "@/lib/utils";
import { type ActivityEvent, ActivityLog } from "./activity-log";
import { CommentComposer } from "./comment-composer";
import { CommentItem } from "./comment-item";
import type { MentionMember } from "./mention-popover";

type CommentThreadProps = {
  comments: CommentData[];
  workspaceId: string;
  issueKey: string;
  issueId?: string;
  members?: MentionMember[];
  viewerId?: string;
  canModerate?: boolean;
  reactionEmojis?: readonly string[];
  /** Cursor for loading older root threads beyond the initial page. */
  nextCursor?: string | null;
  className?: string;
};

/** Prefer the copy with more replies loaded (expanded threads survive refreshes). */
function mergeRoot(local: CommentData, server: CommentData): CommentData {
  if ((local.replies?.length ?? 0) <= (server.replies?.length ?? 0)) return server;
  return {
    ...server,
    replies: local.replies,
    replyCount: Math.max(local.replyCount ?? 0, server.replyCount ?? 0),
    repliesNextCursor: local.repliesNextCursor ?? server.repliesNextCursor,
  };
}

/**
 * Composer plus the discussion list. Roots arrive newest-first in pages of
 * 20; older pages load on demand and survive server refreshes (page-1 data
 * merges over locally loaded pages instead of replacing them).
 */
export function CommentThread({
  comments,
  workspaceId,
  issueKey,
  issueId,
  members = [],
  viewerId,
  canModerate = false,
  reactionEmojis,
  nextCursor: initialCursor = null,
  className,
}: CommentThreadProps) {
  const t = useTranslations("issues");
  const terr = useTranslations("errors");
  const [roots, setRoots] = React.useState(comments);
  const [cursor, setCursor] = React.useState<string | null>(initialCursor);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const [expandedRoots, setExpandedRoots] = React.useState<ReadonlySet<string>>(new Set());
  const [loadingReplyRoots, setLoadingReplyRoots] = React.useState<ReadonlySet<string>>(new Set());
  const [prevComments, setPrevComments] = React.useState(comments);
  if (comments !== prevComments) {
    setPrevComments(comments);
    setRoots((local) => {
      const serverIds = new Set(comments.map((root) => root.id));
      const merged = comments.map((serverRoot) => {
        const localRoot = local.find((root) => root.id === serverRoot.id);
        return localRoot ? mergeRoot(localRoot, serverRoot) : serverRoot;
      });
      return [...merged, ...local.filter((root) => !serverIds.has(root.id))];
    });
  }

  const context = { workspaceId, issueKey, members, reactionEmojis };

  const handleCreatedTop = (node: CommentData) => {
    setRoots((current) => (current.some((root) => root.id === node.id) ? current : [node, ...current]));
  };

  const handleReplyCreated = (rootId: string, node: CommentData) => {
    setRoots((current) =>
      current.map((root) =>
        root.id === rootId ? { ...root, replies: [...(root.replies ?? []), node], replyCount: (root.replyCount ?? 0) + 1 } : root,
      ),
    );
    setExpandedRoots((current) => new Set(current).add(rootId));
  };

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await listCommentsPageAction({ workspaceId, key: issueKey, cursor });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setRoots((current) => {
        const known = new Set(current.map((root) => root.id));
        return [...current, ...result.data.roots.filter((root) => !known.has(root.id))];
      });
      setCursor(result.data.nextCursor);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setLoadingOlder(false);
    }
  };

  const toggleReplies = async (rootId: string) => {
    if (expandedRoots.has(rootId)) {
      setExpandedRoots((current) => {
        const next = new Set(current);
        next.delete(rootId);
        return next;
      });
      return;
    }
    setExpandedRoots((current) => new Set(current).add(rootId));
    const root = roots.find((item) => item.id === rootId);
    if (!root?.repliesNextCursor || loadingReplyRoots.has(rootId)) return;
    setLoadingReplyRoots((current) => new Set(current).add(rootId));
    try {
      const older: CommentData[] = [];
      let repliesCursor: string | null = root.repliesNextCursor;
      // Bounded loop: each page is REPLIES_PAGE_SIZE (20) replies.
      for (let i = 0; i < 25 && repliesCursor; i += 1) {
        const result = await listRepliesPageAction({ workspaceId, key: issueKey, rootId, cursor: repliesCursor });
        if (!result.ok) {
          toast.error(result.error.message);
          break;
        }
        older.unshift(...result.data.replies);
        repliesCursor = result.data.nextCursor;
      }
      setRoots((current) =>
        current.map((item) =>
          item.id === rootId
            ? {
                ...item,
                replies: [
                  ...older.filter((reply) => !(item.replies ?? []).some((loaded) => loaded.id === reply.id)),
                  ...(item.replies ?? []),
                ],
                repliesNextCursor: repliesCursor,
              }
            : item,
        ),
      );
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

  return (
    <section data-slot="comment-thread" className={cn("flex flex-col gap-3", className)}>
      <CommentComposer {...context} issueId={issueId} onSuccess={handleCreatedTop} />
      {roots.length === 0 ? <EmptyState title={t("noComments")} /> : null}
      {roots.length > 0 ? (
        <div className="flex flex-col rounded-lg border border-border bg-card px-3">
          {roots.map((comment) => {
            const mine = comment.author.id === viewerId;
            return (
              <CommentItem
                key={comment.id}
                comment={comment}
                {...context}
                canEdit={mine}
                canDelete={mine || canModerate}
                repliesExpanded={expandedRoots.has(comment.id)}
                repliesLoading={loadingReplyRoots.has(comment.id)}
                onToggleReplies={toggleReplies}
                onReplyCreated={handleReplyCreated}
              />
            );
          })}
        </div>
      ) : null}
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
    </section>
  );
}

type DiscussionTabsProps = {
  comments?: CommentData[];
  thread: {
    workspaceId: string;
    issueKey: string;
    members?: MentionMember[];
    viewerId?: string;
    canModerate?: boolean;
    reactionEmojis?: readonly string[];
    nextCursor?: string | null;
  };
  events: ActivityEvent[];
};

/** Shared Comments / Activity tabs for the full page and the side panel. */
export function DiscussionTabs({ comments, thread, events }: DiscussionTabsProps) {
  const t = useTranslations("issues");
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
        <ActivityLog events={events} />
      </TabsContent>
    </Tabs>
  );
}
