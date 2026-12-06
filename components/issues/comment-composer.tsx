"use client";

import { AtSign, type LucideIcon } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { createCommentAction } from "@/app/actions/comments";
import * as Dialog from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { type MentionMember, MentionPopover } from "./mention-popover";

type CommentComposerProps = {
  workspaceId?: string;
  issueKey?: string;
  members?: MentionMember[];
  parentId?: string | null;
  compact?: boolean;
  autoFocus?: boolean;
  /** Demo mode: used when no workspace context is supplied (for example /showcase). */
  onSubmit?: (body: string) => void;
  /** Kept for the showcase demo; real uploads arrive with phase 5. */
  onAttach?: (files: File[]) => void;
  onSuccess?: () => void;
  onCancel?: () => void;
  placeholder?: string;
  className?: string;
};

type Range = { start: number; end: number };
const CHIP =
  "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30";
const DESTRUCTIVE = "bg-destructive text-destructive-foreground hover:bg-destructive/90";

/** Small shared building blocks for comment controls, kept here so every comment surface looks the same. */
function InlineError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-xs text-destructive">
      {message}
    </p>
  ) : null;
}
function ToolButton({ label, icon: Icon, onClick, danger }: { label: string; icon: LucideIcon; onClick: () => void; danger?: boolean }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      onClick={onClick}
      className={danger ? "text-destructive" : undefined}
    >
      <Icon className="size-4" />
    </Button>
  );
}
function SmallButton({ label, onClick, primary, disabled }: { label: string; onClick: () => void; primary?: boolean; disabled?: boolean }) {
  return (
    <Button type="button" size="sm" variant={primary ? "default" : "ghost"} disabled={disabled} onClick={onClick}>
      {label}
    </Button>
  );
}
function DeleteConfirm({
  open,
  onOpenChange,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog.AlertDialog open={open} onOpenChange={onOpenChange}>
      <Dialog.AlertDialogContent>
        <Dialog.AlertDialogHeader>
          <Dialog.AlertDialogTitle>Delete this comment?</Dialog.AlertDialogTitle>
          <Dialog.AlertDialogDescription>The comment text will be removed. Replies to it stay on the issue.</Dialog.AlertDialogDescription>
        </Dialog.AlertDialogHeader>
        <Dialog.AlertDialogFooter>
          <Dialog.AlertDialogCancel>Cancel</Dialog.AlertDialogCancel>
          <Dialog.AlertDialogAction disabled={busy} onClick={onConfirm} className={DESTRUCTIVE}>
            Delete
          </Dialog.AlertDialogAction>
        </Dialog.AlertDialogFooter>
      </Dialog.AlertDialogContent>
    </Dialog.AlertDialog>
  );
}
function ReactionChip({
  reaction,
  onReact,
}: {
  reaction: { emoji: string; count: number; reacted?: boolean };
  onReact: (emoji: string) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`React ${reaction.emoji}, ${reaction.count}`}
      aria-pressed={reaction.reacted}
      onClick={() => onReact(reaction.emoji)}
      className={cn(CHIP, reaction.reacted && "border-primary/30 bg-primary-subtle text-primary-strong")}
    >
      <span aria-hidden="true">{reaction.emoji}</span> {reaction.count}
    </button>
  );
}

/** Comment and reply editor with caret-aware @mentions and inline validation. */
function CommentComposer({
  workspaceId,
  issueKey,
  members = [],
  parentId,
  compact = false,
  autoFocus = false,
  onSubmit,
  onSuccess,
  onCancel,
  placeholder = "Leave a comment…",
  className,
}: CommentComposerProps) {
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [mentionOpen, setMentionOpen] = React.useState(false);
  const [mentionQuery, setMentionQuery] = React.useState("");
  const [mentionRange, setMentionRange] = React.useState<Range | null>(null);
  const [caret, setCaret] = React.useState<number | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (caret === null) return;
    const element = textareaRef.current;
    if (element) {
      element.focus();
      element.setSelectionRange(caret, caret);
    }
    setCaret(null);
  }, [caret]);

  const currentRange = (): Range => {
    const element = textareaRef.current;
    return element ? { start: element.selectionStart, end: element.selectionEnd } : { start: text.length, end: text.length };
  };
  const insertMention = (member: MentionMember) => {
    const range = mentionRange ?? currentRange();
    // The backend resolves mention tokens by member email (or a single-word name).
    const value = `@${member.email ?? member.name.replace(/\s+/g, ".")} `;
    setText(`${text.slice(0, range.start)}${value}${text.slice(range.end)}`);
    setCaret(range.start + value.length);
    setMentionRange(null);
    setMentionOpen(false);
    setMentionQuery("");
    setError(null);
  };
  const onChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setText(value);
    const position = event.target.selectionStart;
    const match = /(^|\s)@([^\s]*)$/.exec(value.slice(0, position));
    if (match?.index !== undefined) {
      setMentionRange({ start: match.index + (match[1]?.length ?? 0), end: position });
      setMentionQuery(match[2] ?? "");
      setMentionOpen(true);
    } else {
      setMentionRange(null);
      setMentionOpen(false);
    }
  };
  const cancel = () => {
    setText("");
    setError(null);
    setMentionOpen(false);
    onCancel?.();
  };
  const submit = async () => {
    const body = text.trim();
    if (!body) {
      setError("Write a comment first.");
      return;
    }
    if (body.length > 5000) {
      setError("Keep comments under 5000 characters.");
      return;
    }
    if (!workspaceId || !issueKey) {
      onSubmit?.(body);
      setText("");
      return;
    }
    setSending(true);
    setError(null);
    const result = await createCommentAction({ workspaceId, key: issueKey, body, ...(parentId ? { parentId } : {}) });
    setSending(false);
    if (!result.ok) {
      setError(result.error.fields?.body ?? result.error.message);
      return;
    }
    setText("");
    onSuccess?.();
    toast.success(parentId ? "Reply added" : "Comment added");
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey || (compact && !event.shiftKey))) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div
      data-slot="comment-composer"
      className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card", compact ? "p-1.5" : "p-2", className)}
    >
      <Textarea
        ref={textareaRef}
        aria-label={parentId ? "Write a reply" : "Write a comment"}
        aria-invalid={Boolean(error)}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={text}
        onChange={onChange}
        onKeyDown={onKeyDown}
        className={cn("resize-y border-0 px-1 focus-visible:ring-0", compact ? "min-h-8" : "min-h-16")}
      />
      <InlineError message={error} />
      <div className="flex items-center gap-1">
        <MentionPopover
          members={members}
          open={mentionOpen}
          onOpenChange={setMentionOpen}
          query={mentionQuery}
          onQueryChange={setMentionQuery}
          onSelect={insertMention}
        >
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Mention someone">
            <AtSign className="size-4" />
          </Button>
        </MentionPopover>
        {!compact ? (
          <span className="ml-1 hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
            <Kbd>⌘</Kbd>
            <Kbd>↵</Kbd> to submit
          </span>
        ) : null}
        <div className="flex-1" />
        {onCancel || text ? (
          <Button type="button" size="sm" variant="ghost" disabled={sending} onClick={cancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="button" size="sm" disabled={!text.trim() || sending} onClick={() => void submit()}>
          {parentId ? "Reply" : "Comment"}
        </Button>
      </div>
    </div>
  );
}

export { CommentComposer, DeleteConfirm, InlineError, ReactionChip, SmallButton, ToolButton };
