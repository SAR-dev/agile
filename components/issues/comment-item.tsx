"use client";

import { CornerUpLeft, FileImage, FileText, Link2, Pencil, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteCommentAction, toggleReactionAction, updateCommentAction } from "@/app/actions/comments";
import { Lightbox, toLightboxItem } from "@/components/issues/lightbox";
import { UserAvatar } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format/date";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
import { cn } from "@/lib/utils";
import { CommentComposer } from "./comment-composer";
import { useCommentMutation } from "./comment-mutation-context";
import { DeleteConfirm, InlineError, ReactionChip, ReactionEmojiPicker, SmallButton, ToolButton } from "./comment-primitives";
import type { MentionMember } from "./mention-popover";

export type { CommentAttachment, CommentData, CommentReaction, CommentReply } from "@/lib/comments/types";

import type { CommentAttachment, CommentData } from "@/lib/comments/types";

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
  /** Emojis offered in the picker (the project's configured set); defaults to the shared set. */
  reactionEmojis?: readonly string[];
  /** Root-only: reply thread is expanded beyond the latest-2 preview. */
  repliesExpanded?: boolean;
  repliesLoading?: boolean;
  onToggleReplies?: (rootId: string) => void;
  /** Root-only: fetch the next page of older replies. */
  onLoadOlderReplies?: (rootId: string) => void;
  onReplyCreated?: (rootId: string, node: CommentData) => void;
  /** Permalink target to highlight (root or reply). */
  highlightCommentId?: string | null;
  className?: string;
};

const CHIP =
  "inline-flex h-7 max-w-56 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30";

/**
 * File chips under a comment. Images open in a lightbox (arrows move between this
 * comment's images, "Download original" saves the stored file); other files download.
 */
function CommentFiles({ files, className }: { files: CommentAttachment[]; className?: string }) {
  const t = useTranslations("issues");
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);
  const images = files.filter((file) => file.kind === "image");
  const items = images.map(toLightboxItem);
  return (
    <div data-slot="comment-attachments" className={cn("flex flex-wrap gap-1.5", className)}>
      {files.map((file) =>
        file.kind === "image" ? (
          <button
            key={file.id}
            type="button"
            aria-label={t("previewNamed", { name: file.name })}
            onClick={() => setOpenIndex(Math.max(images.indexOf(file), 0))}
            className={CHIP}
          >
            <FileImage className="size-3.5 shrink-0" />
            <span className="truncate">{file.name}</span>
          </button>
        ) : (
          <a key={file.id} href={file.downloadUrl} className={CHIP}>
            <FileText className="size-3.5 shrink-0" />
            <span className="truncate">{file.name}</span>
          </a>
        ),
      )}
      {items.length > 0 ? (
        <Lightbox
          items={items}
          index={openIndex ?? 0}
          onIndexChange={setOpenIndex}
          open={openIndex !== null}
          onOpenChange={(open) => !open && setOpenIndex(null)}
        />
      ) : null}
    </div>
  );
}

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
  reactionEmojis = DEFAULT_REACTION_EMOJIS,
  repliesExpanded = false,
  repliesLoading = false,
  onToggleReplies,
  onLoadOlderReplies,
  onReplyCreated,
  highlightCommentId = null,
  className,
}: CommentItemProps) {
  const t = useTranslations("issues");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const mutation = useCommentMutation();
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
    mutation?.applyNode(result.data);
  };
  const remove = async () => {
    if (busy) return;
    if (!live || !workspaceId || !issueKey) {
      setConfirmOpen(false);
      setRemoved(true);
      onDelete?.();
      return;
    }
    setBusy(true);
    try {
      const result = await deleteCommentAction({ workspaceId, key: issueKey, commentId: comment.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setConfirmOpen(false);
      setRemoved(true);
      mutation?.markDeleted(comment.id);
      toast.success(t("commentDeletedToast"));
    } finally {
      setBusy(false);
    }
  };
  const copyLink = async () => {
    try {
      // Canonical issue URL: the same toolbar renders inside the side sheet,
      // where `location.pathname` is the board/backlog, not the issue page.
      const slug = window.location.pathname.split("/")[2] ?? "";
      const url = `${window.location.origin}/w/${slug}/issues/${issueKey ?? ""}?comment=${comment.id}#comment-${comment.id}`;
      await navigator.clipboard.writeText(url);
      toast.success(t("commentLinkCopied"));
    } catch {
      toast.error(terr("unexpected"));
    }
  };

  const react = async (emoji: string) => {
    if (!live || !workspaceId || !issueKey) return onReact?.(emoji);
    if (busy) return;
    setBusy(true);
    try {
      const result = await toggleReactionAction({ workspaceId, key: issueKey, commentId: comment.id, emoji });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      mutation?.applyNode(result.data);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      id={`comment-${comment.id}`}
      data-slot="comment-item"
      className={cn(
        "group relative flex scroll-mt-20 gap-2 rounded-md border-b border-border py-3 last:border-b-0 target:ring-2 target:ring-ring/40",
        comment.id === highlightCommentId && "ring-2 ring-ring/40",
        className,
      )}
    >
      <UserAvatar id={comment.author.id} name={comment.author.name} src={comment.author.avatarUrl} />
      <div className="min-w-0 flex-1">
        <div className={cn("flex flex-wrap items-baseline gap-x-2", !isDeleted && "max-md:min-h-8 max-md:pr-32")}>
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
                  disabled={busy}
                  onChange={(event) => setEditText(event.target.value)}
                  className="min-h-16"
                />
                <InlineError message={error} />
                <div className="flex justify-end gap-1">
                  <SmallButton label={t("cancel")} disabled={busy} onClick={cancelEdit} />
                  <SmallButton label={t("save")} primary disabled={busy || !editText.trim()} onClick={() => void saveEdit()} />
                </div>
              </div>
            ) : (
              <p className="mt-1 text-sm break-words whitespace-pre-wrap">{body}</p>
            )}
            {comment.attachments?.length ? <CommentFiles files={comment.attachments} className="mt-2" /> : null}
            {comment.reactions?.length ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {comment.reactions.map((reaction) => (
                  <ReactionChip key={reaction.emoji} reaction={reaction} disabled={busy} onReact={(emoji) => void react(emoji)} />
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
                  onSuccess={(node) => {
                    setReplyOpen(false);
                    if (node) onReplyCreated?.(comment.id, node);
                  }}
                  onCancel={() => setReplyOpen(false)}
                />
              </div>
            ) : null}
          </>
        )}
        {comment.replies?.length ? (
          <div className="mt-3 flex flex-col gap-2 border-l border-border pl-3">
            {(() => {
              const loaded = comment.replies;
              const total = comment.replyCount ?? loaded.length;
              const visible = repliesExpanded ? loaded : loaded.slice(-2);
              const hiddenCount = total - visible.length;
              const hasOlder = Boolean(comment.repliesNextCursor);
              const linkClass = "text-xs text-primary underline-offset-2 hover:underline disabled:opacity-60";
              const showControls = (hiddenCount > 0 && !repliesExpanded) || (repliesExpanded && (hasOlder || loaded.length > 2));
              return (
                <>
                  {showControls ? (
                    <div className="flex items-center gap-3">
                      {hiddenCount > 0 && !repliesExpanded ? (
                        <button
                          type="button"
                          disabled={repliesLoading}
                          aria-busy={repliesLoading || undefined}
                          aria-expanded={false}
                          className={linkClass}
                          onClick={() => onToggleReplies?.(comment.id)}
                        >
                          {t("viewAllReplies", { count: total })}
                        </button>
                      ) : null}
                      {repliesExpanded && hasOlder ? (
                        <button
                          type="button"
                          disabled={repliesLoading}
                          aria-busy={repliesLoading || undefined}
                          className={linkClass}
                          onClick={() => onLoadOlderReplies?.(comment.id)}
                        >
                          {t("showOlderReplies")}
                        </button>
                      ) : null}
                      {repliesExpanded && loaded.length > 2 ? (
                        <button type="button" aria-expanded className={linkClass} onClick={() => onToggleReplies?.(comment.id)}>
                          {t("showFewerReplies")}
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {visible.map((reply) => {
                    const gone = Boolean(reply.deleted || reply.deletedAt);
                    return (
                      <div
                        key={reply.id}
                        id={`comment-${reply.id}`}
                        data-slot="comment-reply"
                        className={cn("flex scroll-mt-20 gap-2 rounded-md", reply.id === highlightCommentId && "ring-2 ring-ring/40")}
                      >
                        <UserAvatar id={reply.author.id} name={reply.author.name} src={reply.author.avatarUrl} className="size-5" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-xs font-semibold">{reply.author.name}</span>
                            <span className="text-xs text-muted-foreground">{formatDateTime(reply.createdAt, locale)}</span>
                            {reply.edited || reply.editedAt ? (
                              <span className="text-xs text-muted-foreground">{t("editedMarker")}</span>
                            ) : null}
                          </div>
                          <p className={cn("text-sm", gone && "text-muted-foreground italic")}>{gone ? t("replyDeleted") : reply.body}</p>
                          {reply.attachments?.length ? <CommentFiles files={reply.attachments} className="mt-1.5" /> : null}
                        </div>
                      </div>
                    );
                  })}
                </>
              );
            })()}
          </div>
        ) : null}
      </div>
      {!isDeleted ? (
        <div data-slot="comment-toolbar" className={TOOLBAR}>
          <ToolButton label={t("replyToComment")} icon={CornerUpLeft} onClick={() => setReplyOpen(!replyOpen)} />
          {canEdit ? <ToolButton label={t("editComment")} icon={Pencil} onClick={startEdit} /> : null}
          <ReactionEmojiPicker emojis={reactionEmojis} disabled={busy} onReact={(emoji) => void react(emoji)} />
          <ToolButton label={t("copyCommentLink")} icon={Link2} onClick={() => void copyLink()} />
          {canDelete ? <ToolButton label={t("deleteComment")} icon={Trash2} onClick={() => setConfirmOpen(true)} danger /> : null}
        </div>
      ) : null}
      <DeleteConfirm open={confirmOpen} onOpenChange={setConfirmOpen} busy={busy} onConfirm={() => void remove()} />
    </article>
  );
}

export { CommentItem };
