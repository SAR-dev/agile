"use client";

import type { Editor } from "@tiptap/react";
import { AtSign, Paperclip, Type, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CommentComposerFrame } from "@/components/comments/comment-composer-frame";
import { CommentEditor, type MentionRange } from "@/components/issues/comment-editor";
import { InlineError, ToolButton } from "@/components/issues/comment-primitives";
import { type MentionMember, MentionPopover } from "@/components/issues/mention-popover";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { useValidateFile } from "@/components/uploads/upload-queue";
import { useIssueSearch } from "@/components/wiki/editor/use-issue-search";
import { uploadFile } from "@/lib/attachments/upload-client";
import { hasCommentContent, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";

const EMPTY_DOC: EditorJson = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * Wiki comment editor: the same rich `comment` editor and @mention picker as issue comments,
 * used for new comments, replies and in-place edits. The caller does the saving.
 */
export function WikiCommentComposer({
  workspaceId,
  pageId,
  members = [],
  currentUserId,
  canAttach = false,
  initialDoc,
  placeholder,
  ariaLabel,
  submitLabel,
  compact = false,
  autoFocus = false,
  resetOnSubmit = false,
  onSubmit,
  onCancel,
  className,
}: {
  workspaceId: string;
  pageId: string;
  members?: MentionMember[];
  /** The signed-in user, for the composer avatar. */
  currentUserId?: string;
  /** Offer the paperclip: the comment's files are linked to the page on submit. */
  canAttach?: boolean;
  initialDoc?: EditorJson | null;
  placeholder: string;
  ariaLabel: string;
  submitLabel: string;
  compact?: boolean;
  autoFocus?: boolean;
  /** Clear the editor after a successful submit (new comments and replies). */
  resetOnSubmit?: boolean;
  /** Save the comment. Return an error message to show inline, or null on success. */
  onSubmit: (bodyText: string, doc: EditorJson, attachmentIds: string[]) => Promise<string | null>;
  onCancel?: () => void;
  className?: string;
}) {
  const t = useTranslations("issues");
  const tw = useTranslations("wikiPage");
  const [doc, setDoc] = React.useState<EditorJson>(initialDoc ?? EMPTY_DOC);
  const [resetNonce, setResetNonce] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [mentionOpen, setMentionOpen] = React.useState(false);
  const [mentionQuery, setMentionQuery] = React.useState("");
  const [mentionRange, setMentionRange] = React.useState<MentionRange | null>(null);
  const [files, setFiles] = React.useState<{ id: number; file: File }[]>([]);
  const [toolbarOpen, setToolbarOpen] = React.useState(false);
  const nextFileId = React.useRef(0);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const validateFile = useValidateFile();
  const editorRef = React.useRef<Editor | null>(null);
  const searchIssues = useIssueSearch(workspaceId);
  const viewer = currentUserId ? members.find((member) => member.id === currentUserId) : undefined;
  const bodyLength = plainTextFromCommentJson(doc).trim().length;
  const canCancel = Boolean(onCancel) || hasCommentContent(doc) || files.length > 0;

  const insertMention = (member: MentionMember) => {
    // The backend resolves mention tokens by member email (or a single-word name).
    const value = `@${member.email ?? member.name.replace(/\s+/g, ".")} `;
    const editor = editorRef.current;
    const range = mentionRange ?? (editor ? { from: editor.state.selection.from, to: editor.state.selection.to } : null);
    if (editor && range) editor.chain().focus().deleteRange(range).insertContent(value).run();
    setMentionRange(null);
    setMentionOpen(false);
    setMentionQuery("");
    setError(null);
  };

  const reset = () => {
    setDoc(EMPTY_DOC);
    setFiles([]);
    setResetNonce((count) => count + 1);
  };

  const addFiles = (picked: File[]) => {
    const rejected = picked.map((file) => validateFile(file)).filter((problem): problem is string => problem !== null);
    if (rejected.length > 0) {
      setError(rejected[0] ?? null);
      return;
    }
    const added = picked.map((file) => {
      nextFileId.current += 1;
      return { id: nextFileId.current, file };
    });
    setFiles((current) => [...current, ...added]);
    setError(null);
  };
  const removeFile = (id: number) => setFiles((current) => current.filter((pending) => pending.id !== id));

  const cancel = () => {
    reset();
    setError(null);
    setMentionOpen(false);
    onCancel?.();
  };

  const submit = async () => {
    if (sending) return;
    if (!hasCommentContent(doc)) {
      setError(t("commentEmpty"));
      return;
    }
    const bodyLength = plainTextFromCommentJson(doc).trim().length;
    if (bodyLength > 10000) {
      setError(tw("commentTooLong"));
      return;
    }
    setSending(true);
    setError(null);
    try {
      // Upload first: a comment is only posted when every file made it, so it never loses an attachment.
      const attachmentIds: string[] = [];
      for (const pending of files) {
        const view = await uploadFile({ pageId }, pending.file);
        attachmentIds.push(view.id);
      }
      const message = await onSubmit(plainTextFromCommentJson(doc).trim(), doc, attachmentIds);
      if (message) {
        setError(message);
        return;
      }
      setFiles([]);
      if (resetOnSubmit) reset();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
    } finally {
      setSending(false);
    }
  };

  return (
    <CommentComposerFrame
      compact={compact}
      className={className}
      avatar={
        viewer ? (
          <UserAvatar id={viewer.id} name={viewer.name} src={viewer.avatarUrl} className={compact ? "size-5" : "size-7"} />
        ) : undefined
      }
    >
      <CommentEditor
        key={resetNonce}
        initialDoc={doc}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        compact={compact}
        disabled={sending}
        autoFocus={autoFocus}
        showToolbar={toolbarOpen}
        onEscape={compact ? onCancel : undefined}
        onSearchIssues={searchIssues}
        onDocChange={(next) => {
          setDoc(next);
          setError(null);
        }}
        onMentionChange={(query, range) => {
          setMentionOpen(query !== null);
          setMentionQuery(query ?? "");
          setMentionRange(range);
        }}
        onReady={(editor) => {
          editorRef.current = editor;
        }}
        onSubmitShortcut={() => void submit()}
      />
      <InlineError message={error} />
      {files.length > 0 ? (
        <ul aria-label={t("filesToAttach")} className="flex flex-wrap gap-1">
          {files.map(({ id, file }) => (
            <li key={id} className="inline-flex h-7 max-w-56 items-center gap-1.5 rounded-md border border-border bg-card px-2 text-xs">
              <Paperclip className="size-3" aria-hidden="true" />
              <span className="truncate">{file.name}</span>
              <button type="button" aria-label={t("removeFile", { name: file.name })} onClick={() => removeFile(id)}>
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {canAttach ? (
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
      ) : null}
      <div className="flex items-center gap-1">
        <MentionPopover
          members={members}
          open={mentionOpen}
          onOpenChange={setMentionOpen}
          query={mentionQuery}
          onQueryChange={setMentionQuery}
          onSelect={insertMention}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="max-md:size-8"
            disabled={sending}
            aria-label={t("mentionSomeone")}
          >
            <AtSign className="size-4" />
          </Button>
        </MentionPopover>
        {canAttach ? (
          <ToolButton label={t("attachFile")} icon={Paperclip} disabled={sending} onClick={() => fileInputRef.current?.click()} />
        ) : null}
        <ToolButton
          label={t("formatting")}
          icon={Type}
          active={toolbarOpen}
          disabled={sending}
          onClick={() => setToolbarOpen((open) => !open)}
        />
        {!compact ? (
          <span className="ml-1 hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
            {t.rich("submitHint", { kbd: (chunks: React.ReactNode) => <Kbd>{chunks}</Kbd> })}
          </span>
        ) : null}
        <div className="flex-1" />
        {bodyLength > 9000 ? (
          <span className={bodyLength > 10000 ? "text-xs tabular-nums text-destructive" : "text-xs tabular-nums text-muted-foreground"}>
            {bodyLength}/10000
          </span>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={sending}
          onClick={cancel}
          className={canCancel ? "max-md:h-8" : "invisible max-md:h-8"}
        >
          {t("cancel")}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!hasCommentContent(doc) || sending}
          aria-busy={sending || undefined}
          onClick={() => void submit()}
          className="max-md:h-8"
        >
          {sending ? <Spinner className="size-3.5" /> : null}
          {submitLabel}
        </Button>
      </div>
    </CommentComposerFrame>
  );
}
