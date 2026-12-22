"use client";

import { CalendarClock, Check, EyeOff, Link2, ListTodo, Pencil, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addPageCommentAction,
  deletePageCommentAction,
  listPageCommentsAction,
  resolvePageCommentAction,
  togglePageCommentReactionAction,
  updatePageCommentAction,
} from "@/app/actions/wiki-comments";
import { CommentActions, type CommentMenuItem } from "@/components/comments/comment-actions";
import { CommentEmpty } from "@/components/comments/comment-empty";
import { ReactionChip, ReactionEmojiPicker } from "@/components/comments/comment-reactions";
import { CommentReplyList } from "@/components/comments/comment-reply-list";
import { CommentRow } from "@/components/comments/comment-row";
import { useComposerShortcut } from "@/components/comments/use-composer-shortcut";
import { CommentBody } from "@/components/issues/comment-body";
import { DeleteConfirm } from "@/components/issues/comment-primitives";
import type { MentionMember } from "@/components/issues/mention-popover";
import { useMyDaySource } from "@/components/my-day/use-my-day-source";
import { useAddToTodo } from "@/components/todos/use-add-to-todo";
import { Button } from "@/components/ui/button";
import { flattenReplies, hasDoc, sortRoots } from "@/components/wiki/comment-tree";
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
};

/** One wiki comment, rendered through the shared kit. Root rows own the reply list and reply composer. */
export function WikiPageCommentThread({ variant = "root", ...props }: RowProps) {
  const { comment, workspaceId, spaceKey, pageId, currentUserId, canManage, members = [] } = props;
  const router = useRouter();
  const focusId = useSearchParams().get("comment");
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const ti = useTranslations("issues");
  const terr = useTranslations("errors");
  const tt = useTranslations("todos");
  const { addToTodo, adding } = useAddToTodo(workspaceId);
  const myDay = useMyDaySource(workspaceId, "page_comment", comment.id);
  const tm = useTranslations("myDay");
  const root = variant === "root";
  const replies = React.useMemo(() => (root ? flattenReplies(comment) : []), [root, comment]);
  const containsFocus = Boolean(focusId && replies.some((reply) => reply.id === focusId));
  const [replyOpen, setReplyOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [showThread, setShowThread] = React.useState(containsFocus);
  const [repliesExpanded, setRepliesExpanded] = React.useState(containsFocus);
  const [busy, setBusy] = React.useState(false);
  const own = comment.authorId === currentUserId;
  const modifiable = own || canManage;
  const resolved = root && comment.resolved;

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
  menu.push({ id: "my-day", label: tm("addToMyDay"), icon: CalendarClock, disabled: myDay.busy, onSelect: () => void myDay.addToMyDay() });
  menu.push({
    id: "my-day-hidden",
    label: tm("addToMyDayHidden"),
    icon: EyeOff,
    disabled: myDay.busy,
    onSelect: () => void myDay.addToMyDay(true),
  });
  if (root && modifiable) {
    menu.push({
      id: "resolve",
      label: comment.resolved ? tw("reopen") : tw("resolve"),
      icon: Check,
      disabled: busy,
      onSelect: () =>
        void run(
          () => resolvePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id, resolved: !comment.resolved }),
          comment.resolved ? t("threadReopened") : t("threadResolved"),
        ),
    });
  }
  if (modifiable) menu.push({ id: "delete", label: ti("deleteComment"), icon: Trash2, danger: true, onSelect: () => setConfirmOpen(true) });

  const threadVisible = !resolved || showThread;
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
        resolvedLabel={resolved ? tw("resolved") : null}
        quote={comment.anchor?.quote ?? null}
        highlighted={focusId === comment.id}
        muted={resolved}
        extras={
          <>
            {comment.reactions.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {comment.reactions.map((reaction) => (
                  <ReactionChip key={reaction.emoji} reaction={reaction} disabled={busy} onReact={(emoji) => void react(emoji)} />
                ))}
              </div>
            ) : null}
            {resolved && replies.length > 0 ? (
              <button
                type="button"
                aria-expanded={showThread}
                className="mt-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                onClick={() => setShowThread(!showThread)}
              >
                {showThread ? t("hideThread") : t("showThread", { count: replies.length })}
              </button>
            ) : null}
          </>
        }
        actions={
          editOpen ? null : (
            <CommentActions
              onReply={root && threadVisible && !replyOpen ? () => setReplyOpen(true) : undefined}
              react={<ReactionEmojiPicker emojis={DEFAULT_REACTION_EMOJIS} disabled={busy} onReact={(emoji) => void react(emoji)} />}
              menu={menu}
            />
          )
        }
        composer={
          root && threadVisible && replyOpen ? (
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
          root && threadVisible && replies.length > 0 ? (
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

export function WikiPageCommentsSection({
  comments,
  nextCursor,
  workspaceId,
  spaceKey,
  pageId,
  currentUserId,
  canManage,
  members = [],
}: {
  comments: PageCommentView[];
  /** Cursor for the earlier root comments, when the first page was not the last. */
  nextCursor?: string | null;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  currentUserId: string;
  canManage: boolean;
  members?: MentionMember[];
}) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const ti = useTranslations("issues");
  const terr = useTranslations("errors");
  // Roots newest-first, like issue comments; replies stay oldest-first inside each thread.
  const [roots, setRoots] = React.useState(() => sortRoots(comments));
  const [cursor, setCursor] = React.useState(nextCursor ?? null);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  useComposerShortcut("#comments");
  React.useEffect(() => setRoots(sortRoots(comments)), [comments]);
  React.useEffect(() => setCursor(nextCursor ?? null), [nextCursor]);

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await listPageCommentsAction({ workspaceId, spaceKey, pageId, cursor });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setRoots((current) => {
        const seen = new Set(current.map((comment) => comment.id));
        return sortRoots([...current, ...result.data.roots.filter((comment) => !seen.has(comment.id))]);
      });
      setCursor(result.data.nextCursor);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setLoadingOlder(false);
    }
  };

  const post = async (bodyText: string, bodyJson: EditorJson, attachmentIds: string[]): Promise<string | null> => {
    const result = await addPageCommentAction({ workspaceId, spaceKey, pageId, bodyText, bodyJson, attachmentIds });
    if (!result.ok) return result.error?.fields?.body ?? result.error?.message ?? terr("internal");
    toast.success(ti("commentAdded"));
    router.refresh();
    return null;
  };

  return (
    <section id="comments" className="flex flex-col gap-3">
      <h2 className="flex items-baseline gap-2 text-base font-semibold">
        {ti("comments")}
        {roots.length > 0 ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{roots.length}</span> : null}
      </h2>
      <WikiCommentComposer
        resetOnSubmit
        canAttach
        pageId={pageId}
        workspaceId={workspaceId}
        members={members}
        placeholder={t("writeCommentPlaceholder")}
        ariaLabel={ti("writeCommentAria")}
        submitLabel={ti("comment")}
        onSubmit={post}
      />
      {roots.length === 0 ? <CommentEmpty title={t("noComments")} /> : null}
      {roots.length > 0 ? (
        <div className="flex flex-col">
          {roots.map((comment) => (
            <WikiPageCommentThread
              key={comment.id}
              comment={comment}
              workspaceId={workspaceId}
              spaceKey={spaceKey}
              pageId={pageId}
              currentUserId={currentUserId}
              canManage={canManage}
              members={members}
            />
          ))}
        </div>
      ) : null}
      {cursor ? (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loadingOlder}
            aria-busy={loadingOlder || undefined}
            onClick={() => void loadOlder()}
          >
            {ti("showOlderComments")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
