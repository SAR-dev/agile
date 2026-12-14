"use client";

import { AtSign, Paperclip, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { linkCommentAttachmentsAction } from "@/app/actions/attachments";
import { createCommentAction } from "@/app/actions/comments";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { useValidateFile } from "@/components/uploads/upload-queue";
import { uploadIssueFile } from "@/lib/attachments/upload-client";
import type { CommentNode } from "@/lib/comments/read-model";
import { commentDataFrom } from "@/lib/comments/to-data";
import type { CommentData } from "@/lib/comments/types";
import { cn } from "@/lib/utils";
import { CHIP, InlineError, ToolButton } from "./comment-primitives";
import { type MentionMember, MentionPopover } from "./mention-popover";

type CommentComposerProps = {
  workspaceId?: string;
  issueKey?: string;
  /** Real uploads require the issue id (server actions are keyed by it). */
  issueId?: string;
  members?: MentionMember[];
  parentId?: string | null;
  compact?: boolean;
  autoFocus?: boolean;
  /** Demo mode: used when no workspace context is supplied (for example /showcase). */
  onSubmit?: (body: string) => void;
  /** Demo mode (showcase only); real uploads use `issueId`. */
  onAttach?: (files: File[]) => void;
  /** Per-comment file limit (0 or unset = no client-side cap); the server still enforces it on link. */
  maxFiles?: number;
  /**
   * Live mode: the comment exists on the server but its files are not linked
   * yet. Lets the thread show it right away, so a failed link never leaves a
   * posted comment invisible. Called at most once per comment, before `onSuccess`.
   */
  onCreated?: (node: CommentData) => void;
  /** Called with the finished comment (files linked) ready to insert locally (live mode). */
  onSuccess?: (node: CommentData) => void;
  onCancel?: () => void;
  placeholder?: string;
  className?: string;
};

type Range = { start: number; end: number };
type PendingFile = { id: number; file: File };
/** Comment and reply editor with caret-aware @mentions and inline validation. */
function CommentComposer({
  workspaceId,
  issueKey,
  issueId,
  members = [],
  parentId,
  compact = false,
  autoFocus = false,
  onSubmit,
  onAttach,
  maxFiles = 0,
  onCreated,
  onSuccess,
  onCancel,
  placeholder,
  className,
}: CommentComposerProps) {
  const t = useTranslations("issues");
  const validateFile = useValidateFile();
  const placeholderText = placeholder ?? t("leaveComment");
  const [text, setText] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [files, setFiles] = React.useState<PendingFile[]>([]);
  // A retry after a partial failure must not upload the files that already succeeded.
  const uploadedRef = React.useRef(new Map<number, string>());
  // Set when the comment was created but linking its attachments failed:
  // a retry re-links instead of posting a duplicate comment.
  const createdIdRef = React.useRef<string | null>(null);
  const createdNodeRef = React.useRef<CommentNode | null>(null);
  const submittedBodyRef = React.useRef("");
  const nextFileId = React.useRef(0);
  const [mentionOpen, setMentionOpen] = React.useState(false);
  const [mentionQuery, setMentionQuery] = React.useState("");
  const [mentionRange, setMentionRange] = React.useState<Range | null>(null);
  const [caret, setCaret] = React.useState<number | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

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
    // Editing the text after a link-only failure means a fresh comment on
    // the next submit, not a re-link of the edited body to the old one.
    if (createdIdRef.current && value.trim() !== submittedBodyRef.current) {
      createdIdRef.current = null;
      createdNodeRef.current = null;
    }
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
  const addFiles = (picked: File[]) => {
    if (!issueId) {
      // Demo mode (showcase): hand the files to the demo handler.
      onAttach?.(picked);
      return;
    }
    const rejected = picked.map((file) => validateFile(file)).filter((problem): problem is string => problem !== null);
    if (rejected.length > 0) {
      toast.error(rejected[0]);
      return;
    }
    const added: PendingFile[] = picked.map((file) => {
      nextFileId.current += 1;
      return { id: nextFileId.current, file };
    });
    // Fail before anything uploads: the server only checks the per-comment
    // count when files link, which is after every upload has finished.
    if (maxFiles > 0 && files.length + added.length > maxFiles) {
      toast.error(t("maxFilesPerComment", { max: maxFiles }));
      return;
    }
    setFiles((current) => [...current, ...added]);
    setError(null);
  };
  const removeFile = (id: number) => setFiles((current) => current.filter((pending) => pending.id !== id));
  const cancel = () => {
    setText("");
    setFiles([]);
    uploadedRef.current.clear();
    createdIdRef.current = null;
    createdNodeRef.current = null;
    setError(null);
    setMentionOpen(false);
    onCancel?.();
  };
  const submit = async () => {
    const body = text.trim();
    if (!body) {
      setError(t("commentEmpty"));
      return;
    }
    if (body.length > 5000) {
      setError(t("commentTooLong"));
      return;
    }
    if (!workspaceId || !issueKey) {
      onSubmit?.(body);
      setText("");
      return;
    }
    setSending(true);
    setError(null);
    try {
      // Upload the files to the issue first; the comment is only posted when
      // every upload succeeds, so a comment never loses its attachments.
      const attachmentIds: string[] = [];
      if (files.length > 0) {
        if (!issueId) {
          setError(t("attachmentsNeedIssue"));
          return;
        }
        const failures: string[] = [];
        for (const pending of files) {
          const already = uploadedRef.current.get(pending.id);
          if (already) {
            attachmentIds.push(already);
            continue;
          }
          try {
            const view = await uploadIssueFile(issueId, pending.file, undefined, "comment");
            uploadedRef.current.set(pending.id, view.id);
            attachmentIds.push(view.id);
          } catch (uploadError) {
            failures.push(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
          }
        }
        if (attachmentIds.length < files.length) {
          setError(failures[0] || t("uploadFailed"));
          return;
        }
      }
      let commentId = createdIdRef.current;
      if (!commentId) {
        const result = await createCommentAction({ workspaceId, key: issueKey, body, ...(parentId ? { parentId } : {}) });
        if (!result.ok) {
          setError(result.error.fields?.body ?? result.error.message);
          return;
        }
        commentId = result.data.id;
        createdIdRef.current = commentId;
        createdNodeRef.current = result.data;
        submittedBodyRef.current = body;
        // The comment is real from here on: show it now, even if linking its files fails below.
        if (attachmentIds.length > 0) onCreated?.(commentDataFrom(result.data, ""));
      }
      let createdNode = createdNodeRef.current;
      if (attachmentIds.length > 0) {
        const linked = await linkCommentAttachmentsAction({ commentId, attachmentIds });
        if (!linked.ok) {
          // The comment exists; keep text/files so a retry only re-links.
          setError(linked.error.message);
          return;
        }
        if (createdNode) createdNode = { ...createdNode, attachments: linked.data.attachments };
      }
      createdIdRef.current = null;
      createdNodeRef.current = null;
      setText("");
      setFiles([]);
      uploadedRef.current.clear();
      if (createdNode) onSuccess?.(commentDataFrom(createdNode, ""));
      toast.success(parentId ? t("replyAdded") : t("commentAdded"));
    } finally {
      // Every exit re-enables the composer; a retry after a link failure used
      // to skip the only setSending(false) and leave the textarea disabled.
      setSending(false);
    }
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
        disabled={sending}
        aria-label={parentId ? t("writeReplyAria") : t("writeCommentAria")}
        aria-invalid={Boolean(error)}
        autoFocus={autoFocus}
        placeholder={placeholderText}
        value={text}
        onChange={onChange}
        onKeyDown={onKeyDown}
        className={cn("resize-y border-0 px-1 focus-visible:ring-0", compact ? "min-h-8" : "min-h-16")}
      />
      <InlineError message={error} />
      {files.length > 0 ? (
        <ul aria-label={t("filesToAttach")} className="flex flex-wrap gap-1">
          {files.map(({ id, file }) => (
            <li key={id} className={CHIP}>
              <Paperclip className="size-3" aria-hidden="true" />
              <span className="max-w-36 truncate">{file.name}</span>
              <button type="button" aria-label={t("removeFile", { name: file.name })} onClick={() => removeFile(id)}>
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="sr-only"
        aria-label={t("attachFiles")}
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          if (picked.length) addFiles(picked);
          event.target.value = "";
        }}
      />
      <div className="flex items-center gap-1">
        <MentionPopover
          members={members}
          open={mentionOpen}
          onOpenChange={setMentionOpen}
          query={mentionQuery}
          onQueryChange={setMentionQuery}
          onSelect={insertMention}
        >
          <Button type="button" variant="ghost" size="icon-sm" disabled={sending} aria-label={t("mentionSomeone")}>
            <AtSign className="size-4" />
          </Button>
        </MentionPopover>
        <ToolButton label={t("attachFile")} icon={Paperclip} disabled={sending} onClick={() => fileInputRef.current?.click()} />
        {!compact ? (
          <span className="ml-1 hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
            {t.rich("submitHint", { kbd: (chunks: React.ReactNode) => <Kbd>{chunks}</Kbd> })}
          </span>
        ) : null}
        <div className="flex-1" />
        {onCancel || text ? (
          <Button type="button" size="sm" variant="ghost" disabled={sending} onClick={cancel}>
            {t("cancel")}
          </Button>
        ) : null}
        <Button type="button" size="sm" disabled={!text.trim() || sending} onClick={() => void submit()}>
          {parentId ? t("reply") : t("comment")}
        </Button>
      </div>
    </div>
  );
}

export { CommentComposer };
