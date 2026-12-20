"use client";

import type { Editor } from "@tiptap/react";
import { AtSign } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CommentComposerFrame } from "@/components/comments/comment-composer-frame";
import { CommentEditor, type MentionRange } from "@/components/issues/comment-editor";
import { InlineError } from "@/components/issues/comment-primitives";
import { type MentionMember, MentionPopover } from "@/components/issues/mention-popover";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useIssueSearch } from "@/components/wiki/editor/use-issue-search";
import { hasCommentContent, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";

const EMPTY_DOC: EditorJson = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * Wiki comment editor: the same rich `comment` editor and @mention picker as issue comments,
 * used for new comments, replies and in-place edits. The caller does the saving.
 */
export function WikiCommentComposer({
  workspaceId,
  members = [],
  currentUserId,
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
  members?: MentionMember[];
  /** The signed-in user, for the composer avatar. */
  currentUserId?: string;
  initialDoc?: EditorJson | null;
  placeholder: string;
  ariaLabel: string;
  submitLabel: string;
  compact?: boolean;
  autoFocus?: boolean;
  /** Clear the editor after a successful submit (new comments and replies). */
  resetOnSubmit?: boolean;
  /** Save the comment. Return an error message to show inline, or null on success. */
  onSubmit: (bodyText: string, doc: EditorJson) => Promise<string | null>;
  onCancel?: () => void;
  className?: string;
}) {
  const t = useTranslations("issues");
  const [doc, setDoc] = React.useState<EditorJson>(initialDoc ?? EMPTY_DOC);
  const [resetNonce, setResetNonce] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [mentionOpen, setMentionOpen] = React.useState(false);
  const [mentionQuery, setMentionQuery] = React.useState("");
  const [mentionRange, setMentionRange] = React.useState<MentionRange | null>(null);
  const editorRef = React.useRef<Editor | null>(null);
  const searchIssues = useIssueSearch(workspaceId);
  const viewer = currentUserId ? members.find((member) => member.id === currentUserId) : undefined;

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
    setResetNonce((count) => count + 1);
  };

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
    setSending(true);
    setError(null);
    try {
      const message = await onSubmit(plainTextFromCommentJson(doc).trim(), doc);
      if (message) {
        setError(message);
        return;
      }
      if (resetOnSubmit) reset();
    } finally {
      setSending(false);
    }
  };

  return (
    <CommentComposerFrame
      compact={compact}
      className={className}
      avatar={viewer ? <UserAvatar id={viewer.id} name={viewer.name} src={viewer.avatarUrl} className={compact ? "size-5" : "size-7"} /> : undefined}
    >
      <CommentEditor
        key={resetNonce}
        initialDoc={doc}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        compact={compact}
        disabled={sending}
        autoFocus={autoFocus}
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
        <div className="flex-1" />
        {onCancel || hasCommentContent(doc) ? (
          <Button type="button" size="sm" variant="ghost" disabled={sending} onClick={cancel}>
            {t("cancel")}
          </Button>
        ) : null}
        <Button type="button" size="sm" disabled={!hasCommentContent(doc) || sending} onClick={() => void submit()}>
          {submitLabel}
        </Button>
      </div>
    </CommentComposerFrame>
  );
}
