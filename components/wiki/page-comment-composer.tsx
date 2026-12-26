"use client";

import type { Editor } from "@tiptap/react";
import { AtSign, Paperclip, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CommentComposerActions } from "@/components/comments/comment-composer-actions";
import { CommentComposerFrame, useFocusWithin } from "@/components/comments/comment-composer-frame";
import { CommentEditor, type MentionRange } from "@/components/tickets/comment-editor";
import { InlineError } from "@/components/tickets/comment-primitives";
import { type MentionMember, MentionPopover } from "@/components/tickets/mention-popover";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useValidateFile } from "@/components/uploads/upload-queue";
import { useRedactedOriginals } from "@/components/wiki/editor/use-redacted-originals";
import { useTicketChipSearch } from "@/components/wiki/editor/use-ticket-chip-search";
import { namedCopy, screenshotFileName, uploadFile } from "@/lib/attachments/upload-client";
import { hasCommentContent, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { cn } from "@/lib/utils";

const EMPTY_DOC: EditorJson = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * Wiki comment editor: the same rich `comment` editor and @mention picker as ticket comments,
 * used for new comments, replies and in-place edits. The caller does the saving.
 */
/** Per-comment file limit from the admin upload settings (0 = unlimited). */
export const CommentMaxFiles = React.createContext(0);

export function WikiCommentComposer({
  workspaceId,
  pageId,
  members = [],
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
  const t = useTranslations("tickets");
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
  const { focused, focusProps, clearFocus } = useFocusWithin();
  const nextFileId = React.useRef(0);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const validateFile = useValidateFile();
  const redacted = useRedactedOriginals();
  const maxFiles = React.useContext(CommentMaxFiles);
  const editorRef = React.useRef<Editor | null>(null);
  const searchTickets = useTicketChipSearch(workspaceId);
  const bodyLength = plainTextFromCommentJson(doc).trim().length;
  const pristine = !hasCommentContent(doc) && files.length === 0;
  // A resting composer is one quiet line. Replies and edits (they have onCancel) are opened on purpose, so they keep their buttons.
  const showActions = Boolean(onCancel) || focused || !pristine || toolbarOpen || mentionOpen || sending || Boolean(error);
  // Escape leaves an untouched main composer; with a draft it does nothing, so a draft is never lost by accident.
  const leaveComposer = () => editorRef.current?.commands.blur();
  const onEscape = compact ? onCancel : pristine ? leaveComposer : undefined;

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
    clearFocus();
  };

  const addFiles = (picked: File[]) => {
    const rejected = picked.map((file) => validateFile(file)).filter((problem): problem is string => problem !== null);
    if (rejected.length > 0) {
      setError(rejected[0] ?? null);
      return;
    }
    if (maxFiles > 0 && files.length + picked.length > maxFiles) {
      setError(t("maxFilesPerComment", { max: maxFiles }));
      return;
    }
    const added = picked.map((file) => {
      nextFileId.current += 1;
      return { id: nextFileId.current, file };
    });
    setFiles((current) => [...current, ...added]);
    setError(null);
  };
  // Images pasted or dropped into the text are stored on the page and shown inline.
  const uploadImage = async (file: File): Promise<string | null> => {
    try {
      return (await uploadFile({ pageId }, namedCopy(file, screenshotFileName(new Date())))).downloadUrl;
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
      return null;
    }
  };
  const removeFile = (id: number) => setFiles((current) => current.filter((pending) => pending.id !== id));

  const cancel = () => {
    reset();
    redacted.clear();
    setError(null);
    setMentionOpen(false);
    setToolbarOpen(false);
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
      await redacted.flush(doc);
      setFiles([]);
      if (resetOnSubmit) reset();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
    } finally {
      setSending(false);
    }
  };

  return (
    <CommentComposerFrame compact={compact} className={cn("relative", className)} {...focusProps}>
      <CommentEditor
        key={resetNonce}
        initialDoc={doc}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        compact={compact}
        disabled={sending}
        autoFocus={autoFocus}
        showToolbar={toolbarOpen}
        onEscape={onEscape}
        onSearchTickets={searchTickets}
        onUploadImage={canAttach ? uploadImage : undefined}
        onImageRedacted={redacted.add}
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
      {!compact && !showActions ? (
        // Visible only where the page listens for M (the hook marks its scope) and there is room for it.
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3 hidden items-center gap-1 text-xs text-muted-foreground sm:[[data-composer-shortcut]_&]:flex"
        >
          {t.rich("commentShortcutHint", { kbd: (chunks: React.ReactNode) => <Kbd>{chunks}</Kbd> })}
        </span>
      ) : null}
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
      {showActions ? (
        <CommentComposerActions
          mention={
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
                className="max-md:size-10"
                disabled={sending}
                aria-label={t("mentionSomeone")}
              >
                <AtSign className="size-4" />
              </Button>
            </MentionPopover>
          }
          onAttach={canAttach ? () => fileInputRef.current?.click() : undefined}
          toolbarOpen={toolbarOpen}
          onToggleToolbar={() => setToolbarOpen((open) => !open)}
          compact={compact}
          sending={sending}
          length={bodyLength}
          counterFrom={9000}
          counterMax={10000}
          onCancel={cancel}
          onSubmit={() => void submit()}
          submitLabel={submitLabel}
          canSubmit={hasCommentContent(doc)}
        />
      ) : null}
    </CommentComposerFrame>
  );
}
