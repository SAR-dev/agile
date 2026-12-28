"use client";

import { CalendarClock, Check, EyeOff, Link2, ListTodo, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { linkCommentAttachmentsAction } from "@/app/actions/attachments";
import { deleteCommentAction, toggleReactionAction, updateCommentAction } from "@/app/actions/comments";
import { ClosedByLine } from "@/components/comments/closed-by-line";
import { CommentActions, type CommentMenuItem } from "@/components/comments/comment-actions";
import { CommentComposerFrame } from "@/components/comments/comment-composer-frame";
import { ReactionChip, ReactionEmojiPicker } from "@/components/comments/comment-reactions";
import { CommentReplyList } from "@/components/comments/comment-reply-list";
import { CommentRow } from "@/components/comments/comment-row";
import { useDayPlanSource } from "@/components/day-plan/use-day-plan-source";
import { Lightbox, toLightboxItem } from "@/components/tickets/lightbox";
import { useAddToTodo } from "@/components/todos/use-add-to-todo";
import { useRedactedOriginals } from "@/components/wiki/editor/use-redacted-originals";
import { namedCopy, screenshotFileName, uploadTicketFile } from "@/lib/attachments/upload-client";
import { commentDocFromText, hasCommentContent, inlineImageAttachmentIds, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
import { CommentBody } from "./comment-body";
import { CommentComposer } from "./comment-composer";
import { CommentEditor } from "./comment-editor";
import { CommentFiles } from "./comment-files";
import { useCommentMutation } from "./comment-mutation-context";
import { DeleteConfirm, InlineError, SmallButton } from "./comment-primitives";
import type { MentionMember } from "./mention-popover";

export type { CommentAttachment, CommentData, CommentReaction, CommentReply } from "@/lib/comments/types";

import type { CommentAttachment, CommentData } from "@/lib/comments/types";

type CommentItemProps = {
  comment: CommentData;
  /** Replies render through the same component: compact, no reply button, no nested replies. */
  variant?: "root" | "reply";
  /** Used to decide who can edit or delete each reply. Without it (showcase) replies are editable. */
  viewerId?: string;
  canModerate?: boolean;
  workspaceId?: string;
  ticketKey?: string;
  /** Real ticket id for uploads while editing (inline images). */
  ticketId?: string;
  members?: MentionMember[];
  canEdit?: boolean;
  canDelete?: boolean;
  canComment?: boolean;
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
  /** Root-only: close or reopen the thread. Absent when the viewer may not. */
  onSetResolved?: (rootId: string, resolved: boolean) => void;
  /** Root-only: pin or unpin the thread. Absent when the viewer may not. */
  onSetPinned?: (rootId: string, pinned: boolean) => void;
  /** A close, reopen, pin or unpin is in flight. */
  resolving?: boolean;
  /** Set on the replies of a closed thread, which read quieter like their root. */
  muted?: boolean;
  className?: string;
};

/** Slack-style comment row: author, body, one level of replies and a keyboard-reachable toolbar. */
function CommentItem({
  comment,
  variant = "root",
  viewerId,
  canModerate = false,
  workspaceId,
  ticketKey,
  ticketId,
  members = [],
  canEdit = true,
  canDelete = true,
  canComment = true,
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
  onSetResolved,
  onSetPinned,
  resolving = false,
  muted = false,
  className,
}: CommentItemProps) {
  const t = useTranslations("tickets");
  const terr = useTranslations("errors");
  const mutation = useCommentMutation();
  const redacted = useRedactedOriginals();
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
  const live = Boolean(workspaceId && ticketKey);
  const tt = useTranslations("todos");
  const { addToTodo, adding } = useAddToTodo(workspaceId ?? "");
  const dayPlan = useDayPlanSource(workspaceId ?? "", "comment", comment.id);
  const tm = useTranslations("dayPlan");

  const cancelEdit = () => {
    redacted.clear();
    setEditOpen(false);
    setError(null);
  };
  const startEdit = () => {
    const doc = bodyJson && Object.keys(bodyJson).length > 0 ? (bodyJson as EditorJson) : commentDocFromText(body);
    originalInlineIdsRef.current = inlineImageAttachmentIds(doc);
    redacted.clear();
    setEditDoc(doc);
    setError(null);
    setEditOpen(true);
  };
  const uploadEditImage = async (file: File): Promise<string | null> => {
    if (!ticketId) return null;
    try {
      const view = await uploadTicketFile(ticketId, namedCopy(file, screenshotFileName(new Date())), undefined, "comment");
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
    if (!live || !workspaceId || !ticketKey) {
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
      const result = await updateCommentAction({ workspaceId, key: ticketKey, commentId: comment.id, body: value, bodyJson: doc });
      if (!result.ok) {
        setError(result.error.fields?.body ?? result.error.message);
        return;
      }
      // Before linking, so a replaced original frees its per-comment file slot.
      await redacted.flush(doc);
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
    if (!live || !workspaceId || !ticketKey) {
      setConfirmOpen(false);
      setRemoved(true);
      onDelete?.();
      return;
    }
    setBusy(true);
    try {
      const result = await deleteCommentAction({ workspaceId, key: ticketKey, commentId: comment.id });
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
      // Canonical ticket URL: the same toolbar renders inside the side sheet,
      // where `location.pathname` is the board/backlog, not the ticket page.
      const slug = window.location.pathname.split("/")[2] ?? "";
      const url = `${window.location.origin}/w/${slug}/tickets/${ticketKey ?? ""}?comment=${comment.id}#comment-${comment.id}`;
      await navigator.clipboard.writeText(url);
      toast.success(t("commentLinkCopied"));
    } catch {
      toast.error(terr("unexpected"));
    }
  };

  const react = async (emoji: string) => {
    if (!live || !workspaceId || !ticketKey) return onReact?.(emoji);
    if (busy) return;
    setBusy(true);
    try {
      const result = await toggleReactionAction({ workspaceId, key: ticketKey, commentId: comment.id, emoji });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      mutation?.applyNode(result.data);
    } finally {
      setBusy(false);
    }
  };

  const rootFiles = comment.attachments?.filter((file) => !inlineIds.has(file.id)) ?? [];
  const menu: CommentMenuItem[] = [];
  if (canEdit) menu.push({ id: "edit", label: t("editComment"), icon: Pencil, onSelect: startEdit });
  menu.push({ id: "link", label: t("copyCommentLink"), icon: Link2, onSelect: () => void copyLink() });
  if (live && !isDeleted) {
    menu.push({
      id: "todo",
      label: tt("addToTodo"),
      icon: ListTodo,
      disabled: adding,
      onSelect: () => void addToTodo("comment", comment.id),
    });
    menu.push({
      id: "day-plan",
      label: tm("addToDayPlan"),
      icon: CalendarClock,
      disabled: dayPlan.busy,
      onSelect: () => void dayPlan.addToDayPlan(),
    });
    menu.push({
      id: "day-plan-hidden",
      label: tm("addToDayPlanHidden"),
      icon: EyeOff,
      disabled: dayPlan.busy,
      onSelect: () => void dayPlan.addToDayPlan(true),
    });
  }
  const closed = variant === "root" && Boolean(comment.resolvedAt);
  const canSetResolved = variant === "root" && !isDeleted && Boolean(onSetResolved);
  // A closed thread has to be reopened before it can be pinned.
  if (variant === "root" && !isDeleted && !closed && onSetPinned) {
    const isPinned = Boolean(comment.pinnedAt);
    menu.push({
      id: "pin",
      label: t(isPinned ? "unpinComment" : "pinComment"),
      icon: isPinned ? PinOff : Pin,
      disabled: resolving,
      onSelect: () => onSetPinned(comment.id, !isPinned),
    });
  }
  if (canSetResolved && !closed) {
    menu.push({
      id: "close",
      label: t("closeThread"),
      icon: Check,
      disabled: resolving,
      onSelect: () => onSetResolved?.(comment.id, true),
    });
  }
  if (canDelete) menu.push({ id: "delete", label: t("deleteComment"), icon: Trash2, onSelect: () => setConfirmOpen(true), danger: true });

  const loadedReplies = comment.replies ?? [];
  const totalReplies = comment.replyCount ?? loadedReplies.length;
  const visibleReplies = repliesExpanded ? loadedReplies : loadedReplies.slice(-2);

  return (
    <>
      <CommentRow
        id={comment.id}
        variant={variant}
        author={comment.author}
        createdAt={comment.createdAt}
        editedLabel={isEdited ? t("editedMarker") : null}
        deletedLabel={isDeleted ? t("deletedMarker") : null}
        deletedText={isDeleted ? t(variant === "root" ? "commentDeleted" : "replyDeleted") : null}
        highlighted={comment.id === highlightCommentId}
        muted={muted || closed}
        note={closed && comment.resolvedAt ? <ClosedByLine name={comment.resolvedBy?.name} closedAt={comment.resolvedAt} /> : null}
        className={className}
        extras={
          <>
            {rootFiles.length ? <CommentFiles files={rootFiles} className="mt-2" /> : null}
            {comment.reactions?.length ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {comment.reactions.map((reaction) => (
                  <ReactionChip key={reaction.emoji} reaction={reaction} disabled={busy} onReact={(emoji) => void react(emoji)} />
                ))}
              </div>
            ) : null}
          </>
        }
        actions={
          <CommentActions
            onReply={variant === "root" && canComment !== false ? () => setReplyOpen(!replyOpen) : undefined}
            onReopen={canSetResolved && closed ? () => onSetResolved?.(comment.id, false) : undefined}
            reopenDisabled={resolving}
            react={<ReactionEmojiPicker emojis={reactionEmojis} disabled={busy} onReact={(emoji) => void react(emoji)} />}
            menu={menu}
          />
        }
        composer={
          replyOpen && canComment !== false ? (
            <CommentComposer
              compact
              workspaceId={workspaceId}
              ticketKey={ticketKey}
              ticketId={ticketId}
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
          ) : null
        }
        replies={
          variant === "root" && loadedReplies.length ? (
            <CommentReplyList
              total={totalReplies}
              loaded={loadedReplies.length}
              expanded={repliesExpanded}
              hasOlder={Boolean(comment.repliesNextCursor)}
              loading={repliesLoading}
              onToggle={() => onToggleReplies?.(comment.id)}
              onLoadOlder={() => onLoadOlderReplies?.(comment.id)}
            >
              {visibleReplies.map((reply) => {
                const mine = viewerId ? reply.author.id === viewerId : true;
                return (
                  <CommentItem
                    key={reply.id}
                    variant="reply"
                    comment={reply}
                    workspaceId={workspaceId}
                    ticketKey={ticketKey}
                    ticketId={ticketId}
                    members={members}
                    viewerId={viewerId}
                    canEdit={mine}
                    canDelete={mine || canModerate}
                    reactionEmojis={reactionEmojis}
                    highlightCommentId={highlightCommentId}
                    muted={closed}
                    onReact={onReact}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                );
              })}
            </CommentReplyList>
          ) : null
        }
      >
        {editOpen && editDoc ? (
          <CommentComposerFrame compact>
            <CommentEditor
              initialDoc={editDoc}
              placeholder={t("leaveComment")}
              ariaLabel={t("editComment")}
              disabled={busy}
              autoFocus
              onDocChange={setEditDoc}
              onSubmitShortcut={() => void saveEdit()}
              onUploadImage={uploadEditImage}
              onImageRedacted={redacted.add}
            />
            <InlineError message={error} />
            <div className="flex justify-end gap-1">
              <SmallButton label={t("cancel")} disabled={busy} onClick={cancelEdit} />
              <SmallButton label={t("save")} primary disabled={busy || !hasCommentContent(editDoc)} onClick={() => void saveEdit()} />
            </div>
          </CommentComposerFrame>
        ) : (
          <CommentBody doc={bodyJson} text={body} onImageClick={openInlineImage} />
        )}
      </CommentRow>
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
    </>
  );
}

export { CommentItem };
