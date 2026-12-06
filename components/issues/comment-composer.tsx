"use client";

import { AtSign, Paperclip } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { MentionPopover } from "./mention-popover";
import type { IssuePerson } from "./pickers";

type CommentComposerProps = {
  onSubmit?: (body: string) => void;
  onAttach?: (files: File[]) => void;
  users?: IssuePerson[];
  placeholder?: string;
  className?: string;
};

function handleFor(user: IssuePerson) {
  return `@${user.name.toLowerCase().replace(/\s+/g, ".")}`;
}

/** Comment editor with @mention, file upload and a submit action. */
function CommentComposer({ onSubmit, onAttach, users, placeholder = "Leave a comment…", className }: CommentComposerProps) {
  const [text, setText] = React.useState("");
  const fileId = React.useId();
  const submit = () => {
    const body = text.trim();
    if (!body) return;
    onSubmit?.(body);
    setText("");
  };
  return (
    <div data-slot="comment-composer" className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-2", className)}>
      <Textarea
        aria-label="Comment"
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            submit();
          }
        }}
        className="min-h-16 resize-y border-0 px-1 focus-visible:ring-0"
      />
      <div className="flex items-center gap-1">
        <MentionPopover users={users} onSelect={(user) => setText((current) => `${current}${current ? " " : ""}${handleFor(user)} `)}>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Mention someone">
            <AtSign className="size-4" />
          </Button>
        </MentionPopover>
        <label
          htmlFor={fileId}
          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-foreground hover:bg-accent"
          aria-label="Attach a file"
        >
          <Paperclip className="size-4" />
        </label>
        <input
          id={fileId}
          type="file"
          multiple
          className="sr-only"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            if (files.length) onAttach?.(files);
          }}
        />
        <span className="ml-2 flex items-center gap-1 text-xs text-muted-foreground">
          <Kbd>⌘</Kbd>
          <Kbd>↵</Kbd> to submit
        </span>
        <div className="flex-1" />
        <Button type="button" size="sm" disabled={!text.trim()} onClick={submit}>
          Comment
        </Button>
      </div>
    </div>
  );
}

export { CommentComposer };
