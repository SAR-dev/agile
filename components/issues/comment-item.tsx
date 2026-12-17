"use client";

import { CornerUpLeft, FileImage, FileText, Link2, Pencil, Trash2 } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { linkCommentAttachmentsAction } from "@/app/actions/attachments";
import { deleteCommentAction, toggleReactionAction, updateCommentAction } from "@/app/actions/comments";
import { Lightbox, toLightboxItem } from "@/components/issues/lightbox";
import { UserAvatar } from "@/components/ui/avatar";
import { ProcessingStatus } from "@/components/uploads/processing-status";
import { namedCopy, screenshotFileName, uploadIssueFile } from "@/lib/attachments/upload-client";
import { commentDocFromText, hasCommentContent, inlineImageAttachmentIds, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { formatDateTime } from "@/lib/format/date";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
import { cn } from "@/lib/utils";
import { CommentBody } from "./comment-body";
import { CommentComposer } from "./comment-composer";
import { CommentEditor } from "./comment-editor";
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
  /** Real issue id for uploads while editing (inline images). */
  issueId?: string;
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
        file.processingStatus ? (
          <span key={file.id} className="flex min-w-0 items-center gap-1.5">
            <a href={file.downloadUrl} className={CHIP}>
              <FileText className="size-3.5 shrink-0" />
              <span className="truncate">{file.name}</span>
            </a>
            <ProcessingStatus status={file.processingStatus} />
          </span>
        ) : file.kind === "image" ? (
          <button
            key={file.id}
            type="button"
            aria-label={t("previewNamed", { name: file.name })}
            onClick={() => setOpenIndex(Math.max(images.indexOf(file), 0))}
            className={CHIP}
          >
            {file.previewUrl ? (
              <Image src={file.previewUrl} alt="" width={28} height={28} unoptimized className="size-7 shrink-0 rounded-md object-cover" />
            ) : (
              <FileImage className="size-3.5 shrink-0" />
            )}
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
  issueId,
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
  const [bodyJson, setBodyJson] = React.useState<Record<string, unknown> | undefined>(comment.bodyJson);
  const [editDoc, setEditDoc] = React.useState<EditorJson | null>(null);
  const originalInlineIdsRef = React.useRef<Set<string>>(new Set());
  const [inlineLightboxIndex, setInlineLightboxIndex] = React.useState<number | null>(null);
  const [removed, setRemoved] = React.useState(false);
  const [edited, setEdited] = React.useState(false);
  const [replyOpen, setReplyOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => setBody(comment.body), [comment.body]);
  React.useEffect(() => setBodyJson(comment.bodyJson), [comment.bodyJson]);
  const isDeleted = removed || Boolean(comment.deleted || comment.deletedAt);
  const isEdited = edited || Boolean(comment.edited || comment.editedAt);
  const live = Boolean(workspaceId && issueKey);

  const cancelEdit = () => {
    setEditOpen(false);
    setError(null);
  };
  const startEdit = () => {
    const doc = bodyJson && Object.keys(bodyJson).length > 0 ? (bodyJson as EditorJson) : commentDocFromText(body);
    originalInlineIdsRef.current = inlineImageAttachmentIds(doc);
    setEditDoc(doc);
    setError(null);
    setEditOpen(true);
  };
  const uploadEditImage = async (file: File): Promise<string | null> => {
    if (!issueId) return null;
    try {
      const view = await uploadIssueFile(issueId, namedCopy(file, screenshotFileName(new Date())), undefined, "comment");
      return view.downloadUrl;
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
      return null;
    }
  };

  const saveEdit = async () => {
    const doc = editDoc;
    if (!doc || !hasCommentContent(doc)) return setError(t("commentEmpty"));
    const value = plainTextFromCommentJson(doc).trim();
    if (!live || !workspaceId || !issueKey) {
      setBody(value);
      setBodyJson(doc);
      setEdited(true);
      setEditOpen(false);
      onEdit?.();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await updateCommentAction({ workspaceId, key: issueKey, commentId: comment.id, body: value, bodyJson: doc });
      if (!result.ok) {
        setError(result.error.fields?.body ?? result.error.message);
        return;
      }
      // Link only the inline images added during this edit; a link failure
      // keeps the editor open so a retry re-links without duplicating.
      const newInlineIds = [...inlineImageAttachmentIds(doc)].filter((id) => !originalInlineIdsRef.current.has(id));
      let node = result.data;
      if (newInlineIds.length > 0) {
        const linked = await linkCommentAttachmentsAction({ commentId: comment.id, attachmentIds: newInlineIds });
        if (!linked.ok) {
          setError(linked.error.message);
          return;
        }
        node = { ...node, attachments: linked.data.attachments };
      }
      setBody(value);
      setBodyJson(doc);
      setEdited(true);
      setEditOpen(false);
      toast.success(t("commentUpdated"));
      mutation?.applyNode(node);
    } catch {
      setError(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const inlineIds = inlineImageAttachmentIds(bodyJson);
  const allImageItems = React.useMemo(() => {
    const byId = new Map<string, CommentAttachment>();
    for (const file of comment.attachments ?? []) if (file.kind === "image") byId.set(file.id, file);
    for (const reply of comment.replies ?? []) {
      for (const file of reply.attachments ?? []) if (file.kind === "image") byId.set(file.id, file);
    }
    // Inline images missing from the attachment lists (added by an edit, or a failed
    // link) still open in the lightbox, built from their download path.
    for (const doc of [bodyJson, ...(comment.replies ?? []).map((reply) => reply.bodyJson)]) {
      for (const id of inlineImageAttachmentIds(doc)) {
        if (!byId.has(id)) byId.set(id, { id, name: t("preview"), size: 0, kind: "image", downloadUrl: `/api/attachments/${id}/download` });
      }
    }
    return [...byId.values()].map(toLightboxItem);
  }, [comment.attachments, comment.replies, bodyJson, t]);
  const openInlineImage = (src: string) => {
    const id = /\/api\/attachments\/([0-9a-fA-F-]{36})\//.exec(src)?.[1];
    const index = id ? allImageItems.findIndex((item) => item.id === id) : -1;
    if (index >= 0) setInlineLightboxIndex(index);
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
            {editOpen && editDoc ? (
              <div className="mt-1 flex flex-col gap-1.5 rounded-lg border border-border p-1.5">
                <CommentEditor
                  initialDoc={editDoc}
                  placeholder={t("leaveComment")}
                  ariaLabel={t("editComment")}
                  disabled={busy}
                  autoFocus
                  onDocChange={setEditDoc}
                  onSubmitShortcut={() => void saveEdit()}
                  onUploadImage={uploadEditImage}
                />
                <InlineError message={error} />
                <div className="flex justify-end gap-1">
                  <SmallButton label={t("cancel")} disabled={busy} onClick={cancelEdit} />
                  <SmallButton label={t("save")} primary disabled={busy || !hasCommentContent(editDoc)} onClick={() => void saveEdit()} />
                </div>
              </div>
            ) : (
              <CommentBody doc={bodyJson} text={body} onImageClick={openInlineImage} />
            )}
            {comment.attachments?.filter((file) => !inlineIds.has(file.id))?.length ? (
              <CommentFiles files={comment.attachments.filter((file) => !inlineIds.has(file.id))} className="mt-2" />
            ) : null}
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
                  issueId={issueId}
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
                          {gone ? (
                            <p className="text-sm text-muted-foreground italic">{t("replyDeleted")}</p>
                          ) : (
                            <CommentBody doc={reply.bodyJson} text={reply.body} onImageClick={openInlineImage} />
                          )}
                          {reply.attachments?.filter((file) => !inlineImageAttachmentIds(reply.bodyJson).has(file.id))?.length ? (
                            <CommentFiles
                              files={reply.attachments.filter((file) => !inlineImageAttachmentIds(reply.bodyJson).has(file.id))}
                              className="mt-1.5"
                            />
                          ) : null}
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
      {allImageItems.length > 0 ? (
        <Lightbox
          items={allImageItems}
          index={inlineLightboxIndex ?? 0}
          onIndexChange={setInlineLightboxIndex}
          open={inlineLightboxIndex !== null}
          onOpenChange={(open) => !open && setInlineLightboxIndex(null)}
        />
      ) : null}
      <DeleteConfirm open={confirmOpen} onOpenChange={setConfirmOpen} busy={busy} onConfirm={() => void remove()} />
    </article>
  );
}

export { CommentItem };
