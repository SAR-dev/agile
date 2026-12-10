"use client";

import { CornerUpLeft, FileImage, FileText, Pencil, SmilePlus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteCommentAction, toggleReactionAction, updateCommentAction } from "@/app/actions/comments";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import * as Menu from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { type ActivityEvent, ActivityLog } from "./activity-log";
import { CommentComposer, DeleteConfirm, InlineError, ReactionChip, SmallButton, ToolButton } from "./comment-composer";
import type { MentionMember } from "./mention-popover";
import type { IssuePerson } from "./pickers";

export type CommentReaction = { emoji: string; count: number; reacted?: boolean };
export type CommentReply = { id: string; author: IssuePerson; body: string; createdAt: string; edited?: boolean; deleted?: boolean };
export type CommentAttachment = { id: string; name: string; size: number; kind: "image" | "file"; downloadUrl: string };

export type CommentData = CommentReply & {
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: CommentReaction[];
  /** Files linked to the comment; they are stored under the comment, not the issue. */
  attachments?: CommentAttachment[];
  replies?: CommentData[];
};

const EMOJIS = ["👍", "🎉", "❤️", "👀", "🚀"] as const;
const TOOLBAR =
  "absolute top-2 right-2 flex gap-0.5 rounded-md border border-border bg-card p-0.5 shadow-sm md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 md:focus-within:opacity-100";

type CommentItemProps = {
  comment: CommentData;
  workspaceId?: string;
  issueKey?: string;
  members?: MentionMember[];
  canEdit?: boolean;
  canDelete?: boolean;
  onReply?: (body: string) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onReact?: (emoji: string) => void;
  className?: string;
};

/** Slack-style comment row: author, body, one level of replies and a keyboard-reachable toolbar. */
function CommentItem({
  comment,
  workspaceId,
  issueKey,
  members = [],
  canEdit = true,
  canDelete = true,
  onReply,
  onEdit,
  onDelete,
  onReact,
  className,
}: CommentItemProps) {
  const t = useTranslations("issues");
  const locale = useLocale();
  const refresh = useIssueRefresh();
  const [body, setBody] = React.useState(comment.body);
  const [removed, setRemoved] = React.useState(false);
  const [edited, setEdited] = React.useState(false);
  const [replyOpen, setReplyOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [editText, setEditText] = React.useState(comment.body);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => setBody(comment.body), [comment.body]);
  const isDeleted = removed || Boolean(comment.deleted || comment.deletedAt);
  const isEdited = edited || Boolean(comment.edited || comment.editedAt);
  const live = Boolean(workspaceId && issueKey);

  const cancelEdit = () => {
    setEditOpen(false);
    setError(null);
  };
  const startEdit = () => {
    setEditText(body);
    setError(null);
    setEditOpen(true);
  };
  const saveEdit = async () => {
    const value = editText.trim();
    if (!value) return setError(t("commentEmpty"));
    if (!live || !workspaceId || !issueKey) {
      setBody(value);
      setEdited(true);
      setEditOpen(false);
      onEdit?.();
      return;
    }
    setBusy(true);
    setError(null);
    const result = await updateCommentAction({ workspaceId, key: issueKey, commentId: comment.id, body: value });
    setBusy(false);
    if (!result.ok) return setError(result.error.fields?.body ?? result.error.message);
    setBody(value);
    setEdited(true);
    setEditOpen(false);
    toast.success(t("commentUpdated"));
    refresh();
  };
  const remove = async () => {
    setConfirmOpen(false);
    if (!live || !workspaceId || !issueKey) {
      setRemoved(true);
      onDelete?.();
      return;
    }
    setBusy(true);
    const result = await deleteCommentAction({ workspaceId, key: issueKey, commentId: comment.id });
    setBusy(false);
    if (!result.ok) return toast.error(result.error.message);
    setRemoved(true);
    toast.success(t("commentDeletedToast"));
    refresh();
  };
  const react = async (emoji: string) => {
    if (!live || !workspaceId || !issueKey) return onReact?.(emoji);
    const result = await toggleReactionAction({ workspaceId, key: issueKey, commentId: comment.id, emoji });
    if (!result.ok) return toast.error(result.error.message);
    refresh();
  };

  return (
    <article data-slot="comment-item" className={cn("group relative flex gap-2 border-b border-border py-3 last:border-b-0", className)}>
      <UserAvatar id={comment.author.id} name={comment.author.name} src={comment.author.avatarUrl} />
      <div className="min-w-0 flex-1">
        <div className={cn("flex flex-wrap items-baseline gap-x-2", !isDeleted && "max-md:pr-32")}>
          <span className="text-sm font-semibold">{comment.author.name}</span>
          <span className="text-xs text-muted-foreground">{formatDateTime(comment.createdAt, locale)}</span>
          {isEdited ? <span className="text-xs text-muted-foreground">{t("editedMarker")}</span> : null}
          {isDeleted ? <span className="text-xs text-muted-foreground">{t("deletedMarker")}</span> : null}
        </div>
        {isDeleted ? (
          <p className="mt-1 text-sm text-muted-foreground italic">{t("commentDeleted")}</p>
        ) : (
          <>
            {editOpen ? (
              <div className="mt-1 flex flex-col gap-1.5">
                <Textarea
                  aria-label={t("editComment")}
                  value={editText}
                  onChange={(event) => setEditText(event.target.value)}
                  className="min-h-16"
                />
                <InlineError message={error} />
                <div className="flex justify-end gap-1">
                  <SmallButton label={t("cancel")} onClick={cancelEdit} />
                  <SmallButton label={t("save")} primary disabled={busy || !editText.trim()} onClick={() => void saveEdit()} />
                </div>
              </div>
            ) : (
              <p className="mt-1 text-sm break-words whitespace-pre-wrap">{body}</p>
            )}
            {comment.attachments?.length ? (
              <div data-slot="comment-attachments" className="mt-2 flex flex-wrap gap-1.5">
                {comment.attachments.map((file) => (
                  <a
                    key={file.id}
                    href={file.downloadUrl}
                    className="inline-flex h-7 max-w-56 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                  >
                    {file.kind === "image" ? <FileImage className="size-3.5 shrink-0" /> : <FileText className="size-3.5 shrink-0" />}
                    <span className="truncate">{file.name}</span>
                  </a>
                ))}
              </div>
            ) : null}
            {comment.reactions?.length ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {comment.reactions.map((reaction) => (
                  <ReactionChip key={reaction.emoji} reaction={reaction} onReact={(emoji) => void react(emoji)} />
                ))}
              </div>
            ) : null}
            {replyOpen ? (
              <div className="mt-2">
                <CommentComposer
                  compact
                  workspaceId={workspaceId}
                  issueKey={issueKey}
                  members={members}
                  parentId={comment.id}
                  autoFocus
                  placeholder={t("writeReplyPlaceholder")}
                  onSubmit={(value) => {
                    onReply?.(value);
                    setReplyOpen(false);
                  }}
                  onSuccess={() => setReplyOpen(false)}
                  onCancel={() => setReplyOpen(false)}
                />
              </div>
            ) : null}
          </>
        )}
        {comment.replies?.length ? (
          <div className="mt-3 flex flex-col gap-2 border-l border-border pl-3">
            {comment.replies.map((reply) => {
              const gone = Boolean(reply.deleted || reply.deletedAt);
              return (
                <div key={reply.id} data-slot="comment-reply" className="flex gap-2">
                  <UserAvatar id={reply.author.id} name={reply.author.name} src={reply.author.avatarUrl} className="size-5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-xs font-semibold">{reply.author.name}</span>
                      <span className="text-xs text-muted-foreground">{formatDateTime(reply.createdAt, locale)}</span>
                      {reply.edited || reply.editedAt ? <span className="text-xs text-muted-foreground">{t("editedMarker")}</span> : null}
                    </div>
                    <p className={cn("text-sm", gone && "text-muted-foreground italic")}>{gone ? t("replyDeleted") : reply.body}</p>
                    {reply.attachments?.length ? (
                      <div data-slot="comment-attachments" className="mt-1.5 flex flex-wrap gap-1.5">
                        {reply.attachments.map((file) => (
                          <a
                            key={file.id}
                            href={file.downloadUrl}
                            className="inline-flex h-7 max-w-56 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                          >
                            {file.kind === "image" ? (
                              <FileImage className="size-3.5 shrink-0" />
                            ) : (
                              <FileText className="size-3.5 shrink-0" />
                            )}
                            <span className="truncate">{file.name}</span>
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
      {!isDeleted ? (
        <div data-slot="comment-toolbar" className={TOOLBAR}>
          <ToolButton label={t("replyToComment")} icon={CornerUpLeft} onClick={() => setReplyOpen(!replyOpen)} />
          {canEdit ? <ToolButton label={t("editComment")} icon={Pencil} onClick={startEdit} /> : null}
          <Menu.DropdownMenu>
            <Menu.DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={t("reactToComment")}>
                <SmilePlus className="size-4" />
              </Button>
            </Menu.DropdownMenuTrigger>
            <Menu.DropdownMenuContent align="end">
              {EMOJIS.map((emoji) => (
                <Menu.DropdownMenuItem key={emoji} onSelect={() => void react(emoji)} className="justify-center text-base">
                  {emoji}
                </Menu.DropdownMenuItem>
              ))}
            </Menu.DropdownMenuContent>
          </Menu.DropdownMenu>
          {canDelete ? <ToolButton label={t("deleteComment")} icon={Trash2} onClick={() => setConfirmOpen(true)} danger /> : null}
        </div>
      ) : null}
      <DeleteConfirm open={confirmOpen} onOpenChange={setConfirmOpen} busy={busy} onConfirm={() => void remove()} />
    </article>
  );
}

type CommentThreadProps = {
  comments: CommentData[];
  workspaceId: string;
  issueKey: string;
  issueId?: string;
  members?: MentionMember[];
  viewerId?: string;
  canModerate?: boolean;
  className?: string;
};

/** Composer plus the newest-first discussion list; used on the full page and in the side panel. */
function CommentThread({
  comments,
  workspaceId,
  issueKey,
  issueId,
  members = [],
  viewerId,
  canModerate = false,
  className,
}: CommentThreadProps) {
  const t = useTranslations("issues");
  const refresh = useIssueRefresh();
  const context = { workspaceId, issueKey, members };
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
  thread: { workspaceId: string; issueKey: string; members?: MentionMember[]; viewerId?: string; canModerate?: boolean };
  events: ActivityEvent[];
};

/** Shared Comments / Activity tabs for the full page and the side panel. */
function DiscussionTabs({ comments, thread, events }: DiscussionTabsProps) {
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

export { CommentItem, CommentThread, DiscussionTabs };
