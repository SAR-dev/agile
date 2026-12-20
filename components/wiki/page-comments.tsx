"use client";

import { Check, Link2, Pencil, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addPageCommentAction,
  deletePageCommentAction,
  resolvePageCommentAction,
  updatePageCommentAction,
} from "@/app/actions/wiki-comments";
import { CommentActions, type CommentMenuItem } from "@/components/comments/comment-actions";
import { CommentEmpty } from "@/components/comments/comment-empty";
import { CommentReplyList } from "@/components/comments/comment-reply-list";
import { CommentRow } from "@/components/comments/comment-row";
import { CommentBody } from "@/components/issues/comment-body";
import { DeleteConfirm } from "@/components/issues/comment-primitives";
import type { MentionMember } from "@/components/issues/mention-popover";
import { WikiCommentComposer } from "@/components/wiki/page-comment-composer";
import { commentDocFromText } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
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

/** Replies are one level; anything deeper (old data) is flattened into the same list. */
function flattenReplies(comment: PageCommentView): PageCommentView[] {
  return comment.replies.flatMap((reply) => [reply, ...flattenReplies(reply)]);
}

function hasDoc(doc: Record<string, unknown> | null | undefined): doc is EditorJson {
  return Boolean(doc && doc.type === "doc" && Array.isArray(doc.content) && doc.content.length > 0);
}

/** One wiki comment, rendered through the shared kit. Root rows own the reply list and reply composer. */
export function WikiPageCommentThread({ variant = "root", ...props }: RowProps) {
  const { comment, workspaceId, spaceKey, pageId, currentUserId, canManage, members = [] } = props;
  const router = useRouter();
  const focusId = useSearchParams().get("comment");
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const ti = useTranslations("issues");
  const terr = useTranslations("errors");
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

  const menu: CommentMenuItem[] = [];
  if (own) menu.push({ id: "edit", label: ti("editComment"), icon: Pencil, onSelect: () => setEditOpen(true) });
  menu.push({ id: "link", label: ti("copyCommentLink"), icon: Link2, onSelect: () => void copyLink() });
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
          resolved && replies.length > 0 ? (
            <button
              type="button"
              aria-expanded={showThread}
              className="mt-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              onClick={() => setShowThread(!showThread)}
            >
              {showThread ? t("hideThread") : t("showThread", { count: replies.length })}
            </button>
          ) : null
        }
        actions={
          editOpen ? null : (
            <CommentActions onReply={root && threadVisible && !replyOpen ? () => setReplyOpen(true) : undefined} menu={menu} />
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
              currentUserId={currentUserId}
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
            currentUserId={currentUserId}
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
  workspaceId,
  spaceKey,
  pageId,
  currentUserId,
  canManage,
  members = [],
}: {
  comments: PageCommentView[];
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
  const roots = React.useMemo(() => [...comments].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [comments]);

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
        {comments.length > 0 ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{comments.length}</span> : null}
      </h2>
      <WikiCommentComposer
        resetOnSubmit
        canAttach
        pageId={pageId}
        workspaceId={workspaceId}
        currentUserId={currentUserId}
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
    </section>
  );
}
