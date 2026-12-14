"use client";

import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CommentData } from "@/lib/comments/types";
import { cn } from "@/lib/utils";
import { type ActivityEvent, ActivityLog } from "./activity-log";
import { CommentComposer } from "./comment-composer";
import { CommentItem } from "./comment-item";
import { useIssueRefresh } from "./issue-refresh";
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
  className?: string;
};

/** Composer plus the newest-first discussion list; used on the full page and in the side panel. */
export function CommentThread({
  comments,
  workspaceId,
  issueKey,
  issueId,
  members = [],
  viewerId,
  canModerate = false,
  reactionEmojis,
  className,
}: CommentThreadProps) {
  const t = useTranslations("issues");
  const refresh = useIssueRefresh();
  const context = { workspaceId, issueKey, members, reactionEmojis };
  const ordered = [...comments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <section data-slot="comment-thread" className={cn("flex flex-col gap-3", className)}>
      <CommentComposer {...context} issueId={issueId} onSuccess={() => refresh()} />
      {ordered.length === 0 ? <EmptyState title={t("noComments")} /> : null}
      {ordered.length > 0 ? (
        <div className="flex flex-col rounded-lg border border-border bg-card px-3">
          {ordered.map((comment) => {
            const mine = comment.author.id === viewerId;
            return <CommentItem key={comment.id} comment={comment} {...context} canEdit={mine} canDelete={mine || canModerate} />;
          })}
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
