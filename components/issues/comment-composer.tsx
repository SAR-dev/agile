"use client";

import type { Editor } from "@tiptap/react";
import { AtSign, Paperclip, Type, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { linkCommentAttachmentsAction } from "@/app/actions/attachments";
import { createCommentAction } from "@/app/actions/comments";
import { CommentComposerFrame } from "@/components/comments/comment-composer-frame";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { useValidateFile } from "@/components/uploads/upload-queue";
import { useIssueSearch } from "@/components/wiki/editor/use-issue-search";
import { namedCopy, screenshotFileName, uploadIssueFile } from "@/lib/attachments/upload-client";
import type { CommentNode } from "@/lib/comments/read-model";
import { hasCommentContent, inlineImageAttachmentIds, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import { commentDataFrom } from "@/lib/comments/to-data";
import type { CommentData } from "@/lib/comments/types";
import type { EditorJson } from "@/lib/editor/validate-content";
import { CommentEditor, type MentionRange } from "./comment-editor";
import { CHIP, InlineError, ToolButton } from "./comment-primitives";
import { type MentionMember, MentionPopover } from "./mention-popover";

type CommentComposerProps = {
  workspaceId?: string;
  issueKey?: string;
  /** Real uploads require the issue id (server actions are keyed by it). */
  issueId?: string;
  members?: MentionMember[];
  /** The current user, for the composer avatar (looked up in `members`). */
  viewerId?: string;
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

type PendingFile = { id: number; file: File };
/** Comment and reply editor with caret-aware @mentions and inline validation. */
function CommentComposer({
  workspaceId,
  issueKey,
  issueId,
  members = [],
  viewerId,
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
  const [doc, setDoc] = React.useState<EditorJson>({ type: "doc", content: [{ type: "paragraph" }] });
  const [resetNonce, setResetNonce] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [files, setFiles] = React.useState<PendingFile[]>([]);
  const [toolbarOpen, setToolbarOpen] = React.useState(false);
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

  const searchIssues = useIssueSearch(workspaceId ?? "");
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
    if (!issueId) return null;
    try {
      const view = await uploadIssueFile(issueId, namedCopy(file, screenshotFileName(new Date())), undefined, "comment");
      return view.downloadUrl;
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : t("uploadFailed"));
      return null;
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
    setDoc({ type: "doc", content: [{ type: "paragraph" }] });
    setResetNonce((count) => count + 1);
    setFiles([]);
    uploadedRef.current.clear();
    createdIdRef.current = null;
    createdNodeRef.current = null;
    setError(null);
    setMentionOpen(false);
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
    if (!workspaceId || !issueKey) {
      onSubmit?.(body);
      setDoc({ type: "doc", content: [{ type: "paragraph" }] });
      setResetNonce((count) => count + 1);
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
      // Inline images were uploaded as they were pasted/dropped; link them
      // together with the paperclip files once the comment exists.
      const inlineIds = [...inlineImageAttachmentIds(doc)].filter((id) => !attachmentIds.includes(id));
      const linkIds = [...attachmentIds, ...inlineIds];
      let commentId = createdIdRef.current;
      if (!commentId) {
        const result = await createCommentAction({ workspaceId, key: issueKey, body, bodyJson: doc, ...(parentId ? { parentId } : {}) });
        if (!result.ok) {
          setError(result.error.fields?.body ?? result.error.message);
          return;
        }
        commentId = result.data.id;
        createdIdRef.current = commentId;
        createdNodeRef.current = result.data;
        submittedBodyRef.current = body;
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
      if (createdNode) onSuccess?.(commentDataFrom(createdNode, ""));
      toast.success(parentId ? t("replyAdded") : t("commentAdded"));
    } finally {
      // Every exit re-enables the composer; a retry after a link failure used
      // to skip the only setSending(false) and leave the textarea disabled.
      setSending(false);
    }
  };
  const viewer = viewerId ? members.find((member) => member.id === viewerId) : undefined;
  const bodyLength = plainTextFromCommentJson(doc).trim().length;
  const canCancel = Boolean(onCancel) || hasCommentContent(doc) || files.length > 0;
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
        placeholder={placeholderText}
        onSearchIssues={workspaceId ? searchIssues : undefined}
        ariaLabel={parentId ? t("writeReplyAria") : t("writeCommentAria")}
        compact={compact}
        disabled={sending}
        autoFocus={autoFocus}
        showToolbar={toolbarOpen}
        onEscape={compact ? onCancel : undefined}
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
        <ToolButton label={t("attachFile")} icon={Paperclip} disabled={sending} onClick={() => fileInputRef.current?.click()} />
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
        {bodyLength > 4500 ? (
          <span className={bodyLength > 5000 ? "text-xs tabular-nums text-destructive" : "text-xs tabular-nums text-muted-foreground"}>
            {bodyLength}/5000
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
          {parentId ? t("reply") : t("comment")}
        </Button>
      </div>
    </CommentComposerFrame>
  );
}

export { CommentComposer };
