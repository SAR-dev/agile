"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { useComposerShortcut } from "@/components/comments/use-composer-shortcut";
import { type ActivityEvent, ActivityLog, type LoadOlderActivity } from "@/components/tickets/activity-log";
import { CommentThread } from "@/components/tickets/comment-thread";
import type { MentionMember } from "@/components/tickets/mention-popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CommentData, CommentFocus } from "@/lib/comments/types";

export function TicketDiscussionTabs({
  workspaceId,
  ticketId,
  ticketKey,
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
  canComment = true,
  events,
  hasMoreEvents,
  loadOlderEvents,
}: {
  workspaceId: string;
  ticketId: string;
  ticketKey: string;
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
  canComment?: boolean;
  events: ActivityEvent[];
  /** Older history exists past `events`. */
  hasMoreEvents?: boolean;
  loadOlderEvents?: LoadOlderActivity;
}) {
  const t = useTranslations("tickets");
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
          // Local thread state (posted roots, paging cursor) belongs to one ticket:
          // remount when navigation reuses this route for a different ticket.
          key={ticketId}
          comments={comments}
          workspaceId={workspaceId}
          ticketKey={ticketKey}
          ticketId={ticketId}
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
          canComment={canComment}
        />
      </TabsContent>
      <TabsContent value="activity" className="pt-3">
        <ActivityLog
          // Paged-in history belongs to one ticket: remount when navigation reuses this route for another.
          key={ticketId}
          events={events}
          hasMore={hasMoreEvents}
          loadOlder={loadOlderEvents}
        />
      </TabsContent>
    </Tabs>
  );
}
