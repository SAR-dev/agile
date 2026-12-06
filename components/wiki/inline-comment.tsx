"use client";

import { Check, MessageSquare, Send } from "lucide-react";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type InlineCommentMarkerProps = Omit<React.ComponentProps<"button">, "children"> & {
  count?: number;
  active?: boolean;
};

export function InlineCommentMarker({ count = 1, active, className, ...props }: InlineCommentMarkerProps) {
  return (
    <button
      type="button"
      data-slot="inline-comment-marker"
      aria-label={`${count} inline comment${count === 1 ? "" : "s"}`}
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-md bg-primary-subtle px-1.5 align-middle font-mono text-xs text-primary-strong",
        active && "ring-2 ring-primary",
        className,
      )}
      {...props}
    >
      <MessageSquare className="size-4" /> {count}
    </button>
  );
}

export type CommentReply = { id: string; author: string; body: string; time: string };

export type CommentThreadData = {
  id: string;
  author: string;
  body: string;
  time: string;
  quote?: string;
  resolved?: boolean;
  replies?: CommentReply[];
};

type InlineCommentPopoverProps = {
  thread: CommentThreadData;
  onResolve?: (id: string) => void;
  className?: string;
};

export function InlineCommentPopover({ thread, onResolve, className }: InlineCommentPopoverProps) {
  const [replies, setReplies] = React.useState<CommentReply[]>(thread.replies ?? []);
  const [draft, setDraft] = React.useState("");
  const [resolved, setResolved] = React.useState(Boolean(thread.resolved));
  const count = replies.length + 1;

  const sendReply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setReplies((current) => [...current, { id: `${thread.id}-reply-${current.length + 1}`, author: "You", body, time: "now" }]);
    setDraft("");
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <InlineCommentMarker count={count} active={resolved} />
      </PopoverTrigger>
      <PopoverContent data-slot="inline-comment-popover" align="start" className={cn("w-80 p-3", className)}>
        <div className="flex flex-col gap-3">
          {thread.quote ? <p className="border-l-2 border-primary pl-2 text-xs text-muted-foreground italic">“{thread.quote}”</p> : null}
          <div className="flex gap-2">
            <UserAvatar id={thread.author} name={thread.author} className="size-6" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-xs font-medium">
                {thread.author} <span className="font-normal text-muted-foreground">{thread.time}</span>
              </p>
              <p className="text-sm">{thread.body}</p>
            </div>
          </div>
          {replies.map((reply) => (
            <div key={reply.id} className="flex gap-2 border-t border-border pt-2">
              <UserAvatar id={reply.author} name={reply.author} className="size-6" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-medium">
                  {reply.author} <span className="font-normal text-muted-foreground">{reply.time}</span>
                </p>
                <p className="text-sm">{reply.body}</p>
              </div>
            </div>
          ))}
          <form className="flex items-center gap-2" onSubmit={sendReply}>
            <Input
              aria-label="Reply to comment"
              placeholder="Reply…"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              className="h-7"
            />
            <Button type="submit" size="icon-sm" variant="secondary" aria-label="Send reply">
              <Send className="size-4" />
            </Button>
          </form>
          <div className="flex items-center justify-between border-t border-border pt-2">
            <span className="text-xs text-muted-foreground">{resolved ? "Resolved" : "Open thread"}</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setResolved((value) => !value);
                onResolve?.(thread.id);
              }}
            >
              <Check className="size-4" /> {resolved ? "Reopen" : "Resolve"}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
