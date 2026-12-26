"use client";

import type { Editor } from "@tiptap/react";
import { AtSign, Paperclip, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { linkCommentAttachmentsAction } from "@/app/actions/attachments";
import { createCommentAction } from "@/app/actions/comments";
import { CommentComposerActions } from "@/components/comments/comment-composer-actions";
import { CommentComposerFrame, useFocusWithin } from "@/components/comments/comment-composer-frame";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useValidateFile } from "@/components/uploads/upload-queue";
import { useRedactedOriginals } from "@/components/wiki/editor/use-redacted-originals";
import { useTicketChipSearch } from "@/components/wiki/editor/use-ticket-chip-search";
import { namedCopy, screenshotFileName, uploadTicketFile } from "@/lib/attachments/upload-client";
import type { CommentNode } from "@/lib/comments/read-model";
import { hasCommentContent, inlineImageAttachmentIds, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import { commentDataFrom } from "@/lib/comments/to-data";
import type { CommentData } from "@/lib/comments/types";
import type { EditorJson } from "@/lib/editor/validate-content";
import { cn } from "@/lib/utils";
import { CommentEditor, type MentionRange } from "./comment-editor";
import { CHIP, InlineError } from "./comment-primitives";
import { type MentionMember, MentionPopover } from "./mention-popover";

type CommentComposerProps = {
  workspaceId?: string;
  ticketKey?: string;
  /** Real uploads require the ticket id (server actions are keyed by it). */
  ticketId?: string;
  members?: MentionMember[];
  parentId?: string | null;
  compact?: boolean;
  autoFocus?: boolean;
  /** Showcase: used when no workspace context is supplied (for example /showcase). */
  onSubmit?: (body: string) => void;
  /** Showcase (showcase only); real uploads use `ticketId`. */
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

type PendingFile = { id: number; file: File };
/** Comment and reply editor with caret-aware @mentions and inline validation. */
function CommentComposer({
  workspaceId,
  ticketKey,
  ticketId,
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
  const t = useTranslations("tickets");
  const validateFile = useValidateFile();
  const redacted = useRedactedOriginals();
  const placeholderText = placeholder ?? t("leaveComment");
  const [doc, setDoc] = React.useState<EditorJson>({ type: "doc", content: [{ type: "paragraph" }] });
  const [resetNonce, setResetNonce] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [files, setFiles] = React.useState<PendingFile[]>([]);
  const [toolbarOpen, setToolbarOpen] = React.useState(false);
  const { focused, focusProps, clearFocus } = useFocusWithin();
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
  const [mentionRange, setMentionRange] = React.useState<MentionRange | null>(null);
  const editorRef = React.useRef<Editor | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const searchTickets = useTicketChipSearch(workspaceId ?? "");
  const insertMention = (member: MentionMember) => {
    // The backend resolves mention tokens by member email (or a single-word name).
    const value = `@${member.email ?? member.name.replace(/\s+/g, ".")} `;
    const editor = editorRef.current;
    const range = mentionRange ?? (editor ? { from: editor.state.selection.from, to: editor.state.selection.to } : null);
    if (editor && range) {
      editor.chain().focus().deleteRange(range).insertContent(value).run();
    }
    setMentionRange(null);
    setMentionOpen(false);
    setMentionQuery("");
    setError(null);
  };
  const handleDocChange = (nextDoc: EditorJson) => {
    setDoc(nextDoc);
    // Editing the text after a link-only failure means a fresh comment on
    // the next submit, not a re-link of the edited body to the old one.
    const derived = plainTextFromCommentJson(nextDoc);
    if (createdIdRef.current && derived.trim() !== submittedBodyRef.current) {
      createdIdRef.current = null;
      createdNodeRef.current = null;
    }
  };
  const uploadCommentImage = async (file: File): Promise<string | null> => {
    if (!ticketId) return null;
    try {
      const view = await uploadTicketFile(ticketId, namedCopy(file, screenshotFileName(new Date())), undefined, "comment");
      return view.downloadUrl;
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
      return null;
    }
  };
  const addFiles = (picked: File[]) => {
    if (!ticketId) {
      // Showcase (showcase): hand the files to the demo handler.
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
    setDoc({ type: "doc", content: [{ type: "paragraph" }] });
    setResetNonce((count) => count + 1);
    setFiles([]);
    uploadedRef.current.clear();
    redacted.clear();
    createdIdRef.current = null;
    createdNodeRef.current = null;
    setError(null);
    setMentionOpen(false);
    setToolbarOpen(false);
    clearFocus();
    onCancel?.();
  };
  const submit = async () => {
    const body = plainTextFromCommentJson(doc).trim();
    if (!hasCommentContent(doc)) {
      setError(t("commentEmpty"));
      return;
    }
    if (body.length > 5000) {
      setError(t("commentTooLong"));
      return;
    }
    if (!workspaceId || !ticketKey) {
      onSubmit?.(body);
      setDoc({ type: "doc", content: [{ type: "paragraph" }] });
      setResetNonce((count) => count + 1);
      clearFocus();
      return;
    }
    setSending(true);
    setError(null);
    try {
      // Upload the files to the ticket first; the comment is only posted when
      // every upload succeeds, so a comment never loses its attachments.
      const attachmentIds: string[] = [];
      if (files.length > 0) {
        if (!ticketId) {
          setError(t("attachmentsNeedTicket"));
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
            const view = await uploadTicketFile(ticketId, pending.file, undefined, "comment");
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
      // Inline images were uploaded as they were pasted/dropped; link them
      // together with the paperclip files once the comment exists.
      const inlineIds = [...inlineImageAttachmentIds(doc)].filter((id) => !attachmentIds.includes(id));
      const linkIds = [...attachmentIds, ...inlineIds];
      let commentId = createdIdRef.current;
      if (!commentId) {
        const result = await createCommentAction({ workspaceId, key: ticketKey, body, bodyJson: doc, ...(parentId ? { parentId } : {}) });
        if (!result.ok) {
          setError(result.error.fields?.body ?? result.error.message);
          return;
        }
        commentId = result.data.id;
        createdIdRef.current = commentId;
        createdNodeRef.current = result.data;
        submittedBodyRef.current = body;
        await redacted.flush(doc);
        // The comment is real from here on: show it now, even if linking its files fails below.
        if (linkIds.length > 0) onCreated?.(commentDataFrom(result.data, ""));
      }
      let createdNode = createdNodeRef.current;
      if (linkIds.length > 0) {
        const linked = await linkCommentAttachmentsAction({ commentId, attachmentIds: linkIds });
        if (!linked.ok) {
          // The comment exists; keep text/files so a retry only re-links.
          setError(linked.error.message);
          return;
        }
        if (createdNode) createdNode = { ...createdNode, attachments: linked.data.attachments };
      }
      createdIdRef.current = null;
      createdNodeRef.current = null;
      setDoc({ type: "doc", content: [{ type: "paragraph" }] });
      setResetNonce((count) => count + 1);
      setFiles([]);
      uploadedRef.current.clear();
      clearFocus();
      if (createdNode) onSuccess?.(commentDataFrom(createdNode, ""));
      toast.success(parentId ? t("replyAdded") : t("commentAdded"));
    } finally {
      // Every exit re-enables the composer; a retry after a link failure used
      // to skip the only setSending(false) and leave the textarea disabled.
      setSending(false);
    }
  };
  const bodyLength = plainTextFromCommentJson(doc).trim().length;
  const pristine = !hasCommentContent(doc) && files.length === 0;
  // A resting composer is one quiet line. Replies and edits (they have onCancel) are opened on purpose, so they keep their buttons.
  const showActions = Boolean(onCancel) || focused || !pristine || toolbarOpen || mentionOpen || sending || Boolean(error);
  // Escape leaves an untouched main composer; with a draft it does nothing, so a draft is never lost by accident.
  const leaveComposer = () => editorRef.current?.commands.blur();
  const onEscape = compact ? onCancel : pristine ? leaveComposer : undefined;
  return (
    <CommentComposerFrame compact={compact} className={cn("relative", className)} {...focusProps}>
      <CommentEditor
        key={resetNonce}
        placeholder={placeholderText}
        onSearchTickets={workspaceId ? searchTickets : undefined}
        ariaLabel={parentId ? t("writeReplyAria") : t("writeCommentAria")}
        compact={compact}
        disabled={sending}
        autoFocus={autoFocus}
        showToolbar={toolbarOpen}
        onEscape={onEscape}
        onDocChange={handleDocChange}
        onMentionChange={(query, range) => {
          setMentionOpen(query !== null);
          setMentionQuery(query ?? "");
          setMentionRange(range);
        }}
        onReady={(ed) => {
          editorRef.current = ed;
        }}
        onSubmitShortcut={() => void submit()}
        onUploadImage={uploadCommentImage}
        onImageRedacted={redacted.add}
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
          onAttach={() => fileInputRef.current?.click()}
          toolbarOpen={toolbarOpen}
          onToggleToolbar={() => setToolbarOpen((open) => !open)}
          compact={compact}
          sending={sending}
          length={bodyLength}
          counterFrom={4500}
          counterMax={5000}
          onCancel={cancel}
          onSubmit={() => void submit()}
          submitLabel={parentId ? t("reply") : t("comment")}
          canSubmit={hasCommentContent(doc)}
        />
      ) : null}
    </CommentComposerFrame>
  );
}

export { CommentComposer };
