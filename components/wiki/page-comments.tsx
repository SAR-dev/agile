"use client";

import { Check, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageCommentAction, deletePageCommentAction, resolvePageCommentAction } from "@/app/actions/wiki-comments";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { formatDate } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import type { PageCommentView } from "@/lib/wiki/types";
export function WikiPageCommentThread({
  comment,
  workspaceId,
  spaceKey,
  pageId,
  currentUserId,
  canManage,
  depth = 0,
}: {
  comment: PageCommentView;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  currentUserId: string;
  canManage: boolean;
  depth?: number;
}) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const [replyDraft, setReplyDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const own = comment.authorId === currentUserId;
  const modifiable = own || canManage;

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

  return (
    <div className={cn("flex gap-2", depth > 0 && "ml-8")}>
      <UserAvatar id={comment.authorId} name={comment.author} src={comment.authorAvatarUrl} className="size-6" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-xs font-medium">
          {comment.author}
          <span className="font-normal text-muted-foreground">
            {formatDate(comment.createdAt, locale)}
            {comment.editedAt ? t("editedSuffix") : ""}
          </span>
          {comment.resolved && comment.parentCommentId === null ? (
            <span className="text-xs text-muted-foreground">{t("resolvedSuffix")}</span>
          ) : null}
        </p>
        {comment.anchor ? (
          <p className="mt-1 border-l-2 border-primary pl-2 text-xs text-muted-foreground italic">“{comment.anchor.quote}”</p>
        ) : null}
        <p className="text-sm">{comment.bodyText}</p>
        <div className="mt-1 flex items-center gap-1 text-xs">
          {comment.parentCommentId === null && modifiable ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              className="px-1.5 text-xs"
              onClick={() =>
                run(
                  () => resolvePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id, resolved: !comment.resolved }),
                  comment.resolved ? t("threadReopened") : t("threadResolved"),
                )
              }
            >
              <Check className="size-3" /> {comment.resolved ? tw("reopen") : tw("resolve")}
            </Button>
          ) : null}
          {modifiable ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="ghost" size="sm" disabled={busy} className="px-1.5 text-xs text-muted-foreground">
                  <Trash2 className="size-3" /> {t("delete")}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("deleteCommentTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>{t("deleteCommentBody")}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={busy}>{t("cancel")}</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    disabled={busy}
                    onClick={() =>
                      void run(() => deletePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id }), t("commentDeleted"))
                    }
                  >
                    {t("delete")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>

        {depth === 0 ? (
          <form
            className="mt-2 flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const body = replyDraft.trim();
              if (!body) return;
              void run(
                () => addPageCommentAction({ workspaceId, spaceKey, pageId, parentCommentId: comment.id, bodyText: body }),
                t("replyAdded"),
              ).then((saved) => {
                if (saved) setReplyDraft("");
              });
            }}
          >
            <Input
              aria-label={tw("replyAria")}
              placeholder={tw("replyPlaceholder")}
              value={replyDraft}
              disabled={busy}
              onChange={(event) => setReplyDraft(event.target.value)}
              className="h-7"
            />
            <Button type="submit" size="icon-sm" variant="secondary" aria-label={tw("sendReply")} disabled={busy || !replyDraft.trim()}>
              <Send className="size-4" />
            </Button>
          </form>
        ) : null}

        {comment.replies.map((reply) => (
          <WikiPageCommentThread
            key={reply.id}
            comment={reply}
            workspaceId={workspaceId}
            spaceKey={spaceKey}
            pageId={pageId}
            currentUserId={currentUserId}
            canManage={canManage}
            depth={depth + 1}
          />
        ))}
      </div>
    </div>
  );
}

export function WikiPageCommentsSection({
  comments,
  workspaceId,
  spaceKey,
  pageId,
  currentUserId,
  canManage,
  draft,
  onDraftChange,
  onSubmit,
  posting = false,
}: {
  comments: PageCommentView[];
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  currentUserId: string;
  canManage: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  posting?: boolean;
}) {
  const t = useTranslations("wikiPage");
  const ti = useTranslations("issues");
  return (
    <section id="comments" className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{ti("comments")}</h2>
      {comments.map((comment) => (
        <WikiPageCommentThread
          key={comment.id}
          comment={comment}
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          pageId={pageId}
          currentUserId={currentUserId}
          canManage={canManage}
        />
      ))}
      {comments.length === 0 ? <EmptyState title={t("noComments")} /> : null}
      <form className="flex flex-col gap-2" onSubmit={onSubmit}>
        <Textarea
          aria-label={ti("writeCommentAria")}
          placeholder={t("writeCommentPlaceholder")}
          value={draft}
          disabled={posting}
          onChange={(event) => onDraftChange(event.target.value)}
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={posting || !draft.trim()}>
            {ti("comment")}
          </Button>
        </div>
      </form>
    </section>
  );
}
