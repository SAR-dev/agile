"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { useComposerShortcut } from "@/components/comments/use-composer-shortcut";
import { type ActivityEvent, ActivityLog, type LoadOlderActivity } from "@/components/issues/activity-log";
import { CommentThread } from "@/components/issues/comment-thread";
import type { MentionMember } from "@/components/issues/mention-popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CommentData, CommentFocus } from "@/lib/comments/types";

export function IssueDiscussionTabs({
  workspaceId,
  issueId,
  issueKey,
  comments,
  members,
  viewerId,
  canModerate,
  reactionEmojis,
  maxFiles,
  nextCursor,
  focus,
  closedCount,
  canCloseOwn,
  canCloseOthers,
  pinned,
  canPin,
  events,
  hasMoreEvents,
  loadOlderEvents,
}: {
  workspaceId: string;
  issueId: string;
  issueKey: string;
  comments: CommentData[];
  members: MentionMember[];
  viewerId: string;
  canModerate: boolean;
  reactionEmojis?: readonly string[];
  /** Per-comment file limit (0 = unlimited). */
  maxFiles?: number;
  nextCursor?: string | null;
  focus?: CommentFocus | null;
  closedCount?: number;
  canCloseOwn?: boolean;
  canCloseOthers?: boolean;
  /** The pinned summary thread, which is not in `comments`. */
  pinned?: CommentData | null;
  canPin?: boolean;
  events: ActivityEvent[];
  /** Older history exists past `events`. */
  hasMoreEvents?: boolean;
  loadOlderEvents?: LoadOlderActivity;
}) {
  const t = useTranslations("issues");
  const [tab, setTab] = React.useState("comments");
  const scopeRef = React.useRef<HTMLDivElement>(null);
  // `M` jumps to the comment box, switching back from Activity first.
  useComposerShortcut(scopeRef, () => setTab("comments"));
  return (
    <Tabs ref={scopeRef} value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="comments">{t("comments")}</TabsTrigger>
        <TabsTrigger value="activity">{t("activity")}</TabsTrigger>
      </TabsList>
      <TabsContent value="comments" className="pt-3">
        <CommentThread
          // Local thread state (posted roots, paging cursor) belongs to one issue:
          // remount when navigation reuses this route for a different issue.
          key={issueId}
          comments={comments}
          workspaceId={workspaceId}
          issueKey={issueKey}
          issueId={issueId}
          members={members}
          viewerId={viewerId}
          canModerate={canModerate}
          reactionEmojis={reactionEmojis}
          maxFiles={maxFiles}
          nextCursor={nextCursor}
          focus={focus}
          closedCount={closedCount}
          canCloseOwn={canCloseOwn}
          canCloseOthers={canCloseOthers}
          pinned={pinned}
          canPin={canPin}
        />
      </TabsContent>
      <TabsContent value="activity" className="pt-3">
        <ActivityLog
          // Paged-in history belongs to one issue: remount when navigation reuses this route for another.
          key={issueId}
          events={events}
          hasMore={hasMoreEvents}
          loadOlder={loadOlderEvents}
        />
      </TabsContent>
    </Tabs>
  );
}
