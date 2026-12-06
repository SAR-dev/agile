"use client";

import { CornerUpLeft, Pencil, SmilePlus, Trash2 } from "lucide-react";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { IssuePerson } from "./pickers";

export type CommentReaction = { emoji: string; count: number; reacted?: boolean };
export type CommentReply = { id: string; author: IssuePerson; body: string; createdAt: string; edited?: boolean; deleted?: boolean };
export type CommentData = CommentReply & { reactions?: CommentReaction[]; replies?: CommentReply[] };

type CommentItemProps = {
  comment: CommentData;
  onReply?: (body: string) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onReact?: (emoji: string) => void;
  className?: string;
};

/** Single-level threaded comment with hover actions, reactions and edit/delete markers. */
function CommentItem({ comment, onReply, onEdit, onDelete, onReact, className }: CommentItemProps) {
  const [replyOpen, setReplyOpen] = React.useState(false);
  const [replyText, setReplyText] = React.useState("");
  const [deleted, setDeleted] = React.useState(false);
  const isDeleted = deleted || comment.deleted === true;

  const sendReply = () => {
    const body = replyText.trim();
    if (!body) return;
    onReply?.(body);
    setReplyText("");
    setReplyOpen(false);
  };

  return (
    <article data-slot="comment-item" className={cn("group relative flex gap-2 border-b border-border py-3 last:border-b-0", className)}>
      <UserAvatar id={comment.author.id} name={comment.author.name} src={comment.author.avatarUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold">{comment.author.name}</span>
          <span className="text-xs text-muted-foreground">{comment.createdAt}</span>
          {comment.edited ? <span className="text-xs text-muted-foreground">(edited)</span> : null}
        </div>
        {isDeleted ? (
          <p className="mt-1 text-sm text-muted-foreground italic">This comment was deleted.</p>
        ) : (
          <>
            <p className="mt-1 text-sm break-words whitespace-pre-wrap">{comment.body}</p>
            {comment.reactions?.length ? (
              <div className="mt-2 flex flex-wrap gap-1">
                {comment.reactions.map((reaction) => (
                  <button
                    key={reaction.emoji}
                    type="button"
                    aria-label={`React ${reaction.emoji}, ${reaction.count}`}
                    aria-pressed={reaction.reacted}
                    onClick={() => onReact?.(reaction.emoji)}
                    className={cn(
                      "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
                      reaction.reacted ? "border-primary/30 bg-primary-subtle text-primary-strong" : "border-border bg-card",
                    )}
                  >
                    <span aria-hidden="true">{reaction.emoji}</span> {reaction.count}
                  </button>
                ))}
              </div>
            ) : null}
            {comment.replies?.length ? (
              <div className="mt-3 flex flex-col gap-2 border-l border-border pl-3">
                {comment.replies.map((reply) => (
                  <div key={reply.id} data-slot="comment-reply" className="flex gap-2">
                    <UserAvatar id={reply.author.id} name={reply.author.name} src={reply.author.avatarUrl} className="size-5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-semibold">{reply.author.name}</span>
                        <span className="text-xs text-muted-foreground">{reply.createdAt}</span>
                        {reply.edited ? <span className="text-xs text-muted-foreground">(edited)</span> : null}
                      </div>
                      <p className={cn("text-sm", reply.deleted && "text-muted-foreground italic")}>
                        {reply.deleted ? "This reply was deleted." : reply.body}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
            {replyOpen ? (
              <div className="mt-2 flex gap-2">
                <Input
                  aria-label="Reply"
                  placeholder="Write a reply…"
                  value={replyText}
                  onChange={(event) => setReplyText(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") sendReply();
                  }}
                />
                <Button type="button" size="sm" disabled={!replyText.trim()} onClick={sendReply}>
                  Reply
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
      {!isDeleted ? (
        <div className="absolute top-2 right-2 flex gap-0.5 rounded-md border border-border bg-card p-0.5 opacity-0 shadow-sm group-hover:opacity-100 group-focus-within:opacity-100">
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Reply to comment" onClick={() => setReplyOpen((open) => !open)}>
            <CornerUpLeft className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Edit comment" onClick={onEdit}>
            <Pencil className="size-4" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="React with thumbs up" onClick={() => onReact?.("👍")}>
            <SmilePlus className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Delete comment"
            onClick={() => {
              setDeleted(true);
              onDelete?.();
            }}
            className="text-destructive"
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ) : null}
    </article>
  );
}

export { CommentItem };
