"use client";

import { CalendarClock, Check, EyeOff, Link2, ListTodo, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addPageCommentAction,
  deletePageCommentAction,
  pinPageCommentAction,
  resolvePageCommentAction,
  togglePageCommentReactionAction,
  updatePageCommentAction,
} from "@/app/actions/wiki-comments";
import { ClosedByLine } from "@/components/comments/closed-by-line";
import { CommentActions, type CommentMenuItem } from "@/components/comments/comment-actions";
import { ReactionChip, ReactionEmojiPicker } from "@/components/comments/comment-reactions";
import { CommentReplyList } from "@/components/comments/comment-reply-list";
import { CommentRow } from "@/components/comments/comment-row";
import { useDayPlanSource } from "@/components/day-plan/use-day-plan-source";
import { CommentBody } from "@/components/tickets/comment-body";
import { DeleteConfirm } from "@/components/tickets/comment-primitives";
import type { MentionMember } from "@/components/tickets/mention-popover";
import { useAddToTodo } from "@/components/todos/use-add-to-todo";
import { flattenReplies, hasDoc } from "@/components/wiki/comment-tree";
import { WikiCommentComposer } from "@/components/wiki/page-comment-composer";
import { commentDocFromText } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
import type { PageCommentView } from "@/lib/wiki/types";

type RowProps = {
  comment: PageCommentView;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  currentUserId: string;
  canManage: boolean;
  members?: MentionMember[];
  variant?: "root" | "reply";
  /** Set on the replies of a closed thread, which read quieter like their root. */
  muted?: boolean;
  /** Root-only: this thread was just closed or reopened (by the button or by a reply). */
  onResolvedChange?: (comment: PageCommentView, resolved: boolean) => void;
  /** Root-only: this thread was just pinned or unpinned. */
  onPinnedChange?: (comment: PageCommentView, pinned: boolean) => void;
};

/** One wiki comment, rendered through the shared kit. Root rows own the reply list and reply composer. */
export function WikiPageCommentThread({ variant = "root", muted = false, onResolvedChange, onPinnedChange, ...props }: RowProps) {
  const { comment, workspaceId, spaceKey, pageId, currentUserId, canManage, members = [] } = props;
  const router = useRouter();
  const focusId = useSearchParams().get("comment");
  const t = useTranslations("wikiPage");
  const ti = useTranslations("tickets");
  const terr = useTranslations("errors");
  const tt = useTranslations("todos");
  const { addToTodo, adding } = useAddToTodo(workspaceId);
  const dayPlan = useDayPlanSource(workspaceId, "page_comment", comment.id);
  const tm = useTranslations("dayPlan");
  const root = variant === "root";
  const replies = React.useMemo(() => (root ? flattenReplies(comment) : []), [root, comment]);
  const containsFocus = Boolean(focusId && replies.some((reply) => reply.id === focusId));
  const [replyOpen, setReplyOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [repliesExpanded, setRepliesExpanded] = React.useState(containsFocus);
  const [busy, setBusy] = React.useState(false);
  const own = comment.authorId === currentUserId;
  const modifiable = own || canManage;
  const resolved = root && comment.resolved;

  // A reply opened from a permalink may only arrive after this row has mounted.
  React.useEffect(() => {
    if (containsFocus) setRepliesExpanded(true);
  }, [containsFocus]);

  // A permalink to this comment (or to a reply hidden in a collapsed thread) scrolls it into view.
  React.useEffect(() => {
    if (focusId === comment.id) document.getElementById(`comment-${comment.id}`)?.scrollIntoView({ block: "center" });
  }, [focusId, comment.id]);

  const run = async (action: () => Promise<{ ok: boolean; error?: { message: string } }>, message: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return false;
      }
      toast.success(message);
      router.refresh();
      return true;
    } catch {
      toast.error(terr("unexpected"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitReply = async (bodyText: string, bodyJson: EditorJson, attachmentIds: string[]): Promise<string | null> => {
    const result = await addPageCommentAction({
      workspaceId,
      spaceKey,
      pageId,
      parentCommentId: comment.id,
      bodyText,
      bodyJson,
      attachmentIds,
    });
    if (!result.ok) return result.error?.fields?.body ?? result.error?.message ?? terr("internal");
    toast.success(t("replyAdded"));
    setReplyOpen(false);
    // The server reopened a closed thread along with the reply.
    if (resolved) onResolvedChange?.(comment, false);
    router.refresh();
    return null;
  };

  const submitEdit = async (bodyText: string, bodyJson: EditorJson): Promise<string | null> => {
    const result = await updatePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id, bodyText, bodyJson });
    if (!result.ok) return result.error?.fields?.body ?? result.error?.message ?? terr("internal");
    toast.success(ti("commentUpdated"));
    setEditOpen(false);
    router.refresh();
    return null;
  };

  const copyLink = async () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}?comment=${comment.id}#comment-${comment.id}`;
      await navigator.clipboard.writeText(url);
      toast.success(ti("commentLinkCopied"));
    } catch {
      toast.error(terr("unexpected"));
    }
  };

  const react = async (emoji: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await togglePageCommentReactionAction({ workspaceId, spaceKey, pageId, commentId: comment.id, emoji });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const menu: CommentMenuItem[] = [];
  if (own) menu.push({ id: "edit", label: ti("editComment"), icon: Pencil, onSelect: () => setEditOpen(true) });
  menu.push({ id: "link", label: ti("copyCommentLink"), icon: Link2, onSelect: () => void copyLink() });
  menu.push({
    id: "todo",
    label: tt("addToTodo"),
    icon: ListTodo,
    disabled: adding,
    onSelect: () => void addToTodo("page_comment", comment.id),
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
  const setResolved = (next: boolean) =>
    void run(
      () => resolvePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id, resolved: next }),
      ti(next ? "threadClosed" : "threadReopened"),
    ).then((ok) => {
      if (ok) onResolvedChange?.(comment, next);
    });
  const isPinned = comment.pinnedAt !== null;
  const setPinned = (next: boolean) =>
    void run(
      () => pinPageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id, pinned: next }),
      ti(next ? "threadPinned" : "threadUnpinned"),
    ).then((ok) => {
      if (ok) onPinnedChange?.(comment, next);
    });
  // Pinning is for space admins, and a closed thread has to be reopened first.
  if (root && canManage && !resolved) {
    menu.push({
      id: "pin",
      label: ti(isPinned ? "unpinComment" : "pinComment"),
      icon: isPinned ? PinOff : Pin,
      disabled: busy,
      onSelect: () => setPinned(!isPinned),
    });
  }
  if (root && modifiable && !resolved) {
    menu.push({ id: "close", label: ti("closeThread"), icon: Check, disabled: busy, onSelect: () => setResolved(true) });
  }
  if (modifiable) menu.push({ id: "delete", label: ti("deleteComment"), icon: Trash2, danger: true, onSelect: () => setConfirmOpen(true) });

  const visibleReplies = repliesExpanded ? replies : replies.slice(-2);
  const editDoc = hasDoc(comment.bodyJson) ? comment.bodyJson : commentDocFromText(comment.bodyText);

  return (
    <>
      <CommentRow
        id={comment.id}
        variant={variant}
        author={{ id: comment.authorId, name: comment.author, avatarUrl: comment.authorAvatarUrl }}
        createdAt={comment.createdAt}
        editedLabel={comment.editedAt ? ti("editedMarker") : null}
        note={resolved && comment.resolvedAt ? <ClosedByLine name={comment.resolvedBy?.name} closedAt={comment.resolvedAt} /> : null}
        quote={comment.anchor?.quote ?? null}
        highlighted={focusId === comment.id}
        muted={muted || resolved}
        extras={
          comment.reactions.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1">
              {comment.reactions.map((reaction) => (
                <ReactionChip key={reaction.emoji} reaction={reaction} disabled={busy} onReact={(emoji) => void react(emoji)} />
              ))}
            </div>
          ) : null
        }
        actions={
          editOpen ? null : (
            <CommentActions
              onReply={root && !replyOpen ? () => setReplyOpen(true) : undefined}
              onReopen={resolved && modifiable ? () => setResolved(false) : undefined}
              reopenDisabled={busy}
              react={<ReactionEmojiPicker emojis={DEFAULT_REACTION_EMOJIS} disabled={busy} onReact={(emoji) => void react(emoji)} />}
              menu={menu}
            />
          )
        }
        composer={
          root && replyOpen ? (
            <WikiCommentComposer
              compact
              autoFocus
              resetOnSubmit
              canAttach
              pageId={pageId}
              workspaceId={workspaceId}
              members={members}
              placeholder={ti("writeReplyPlaceholder")}
              ariaLabel={ti("writeReplyAria")}
              submitLabel={ti("reply")}
              onSubmit={submitReply}
              onCancel={() => setReplyOpen(false)}
            />
          ) : null
        }
        replies={
          root && replies.length > 0 ? (
            <CommentReplyList
              total={replies.length}
              loaded={replies.length}
              expanded={repliesExpanded}
              hasOlder={false}
              onToggle={() => setRepliesExpanded(!repliesExpanded)}
            >
              {visibleReplies.map((reply) => (
                <WikiPageCommentThread
                  key={reply.id}
                  variant="reply"
                  comment={{ ...reply, replies: [] }}
                  workspaceId={workspaceId}
                  spaceKey={spaceKey}
                  pageId={pageId}
                  currentUserId={currentUserId}
                  canManage={canManage}
                  members={members}
                  muted={resolved}
                />
              ))}
            </CommentReplyList>
          ) : null
        }
      >
        {editOpen ? (
          <WikiCommentComposer
            compact
            autoFocus
            pageId={pageId}
            workspaceId={workspaceId}
            members={members}
            initialDoc={editDoc}
            placeholder={ti("leaveComment")}
            ariaLabel={ti("editComment")}
            submitLabel={ti("save")}
            onSubmit={submitEdit}
            onCancel={() => setEditOpen(false)}
          />
        ) : (
          <CommentBody doc={comment.bodyJson} text={comment.bodyText} />
        )}
      </CommentRow>
      <DeleteConfirm
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        busy={busy}
        onConfirm={() =>
          void run(() => deletePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id }), t("commentDeleted")).then(() =>
            setConfirmOpen(false),
          )
        }
      />
    </>
  );
}
