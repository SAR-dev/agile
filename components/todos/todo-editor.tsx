"use client";

import type { Editor } from "@tiptap/react";
import { Type } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CommentComposerFrame, useFocusWithin } from "@/components/comments/comment-composer-frame";
import { CommentEditor } from "@/components/tickets/comment-editor";
import { InlineError } from "@/components/tickets/comment-primitives";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ToolButton } from "@/components/wiki/editor/tool-button";
import { useTicketChipSearch } from "@/components/wiki/editor/use-ticket-chip-search";
import { hasCommentContent, plainTextFromCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { TODO_MAX_TEXT } from "@/lib/todos/rich-text";

const EMPTY_DOC: EditorJson = { type: "doc", content: [{ type: "paragraph" }] };

/**
 * The comment editor with a save row. With `onCancel` it edits an existing item;
 * without it, it adds new ones and empties itself after each save.
 */
export function TodoEditor({
  workspaceId,
  initialDoc,
  ariaLabel,
  submitLabel,
  onSave,
  onCancel,
}: {
  workspaceId: string;
  initialDoc?: EditorJson;
  ariaLabel: string;
  submitLabel: string;
  /** Returns a message to show, or null once saved. */
  onSave: (doc: EditorJson) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const t = useTranslations("todos");
  const ti = useTranslations("tickets");
  const [doc, setDoc] = React.useState<EditorJson>(initialDoc ?? EMPTY_DOC);
  const [resetNonce, setResetNonce] = React.useState(0);
  const [toolbarOpen, setToolbarOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const editorRef = React.useRef<Editor | null>(null);
  const searchTickets = useTicketChipSearch(workspaceId);
  const length = plainTextFromCommentJson(doc).trim().length;
  const canSave = hasCommentContent(doc) && length <= TODO_MAX_TEXT;
  const { focused, focusProps, clearFocus } = useFocusWithin();
  // Like the comment composer: the new to-do box is one quiet line until it is in use.
  const showActions = Boolean(onCancel) || focused || hasCommentContent(doc) || toolbarOpen || saving || Boolean(error);

  const save = async () => {
    // The keyboard shortcut reaches here too, so check what the button checks.
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      const problem = await onSave(doc);
      if (problem) {
        setError(problem);
      } else if (!onCancel) {
        setDoc(EMPTY_DOC);
        setResetNonce((count) => count + 1);
        // The remounted editor sends no blur event.
        clearFocus();
      }
    } catch {
      setError(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <CommentComposerFrame {...focusProps}>
      <CommentEditor
        key={resetNonce}
        initialDoc={resetNonce === 0 ? initialDoc : null}
        placeholder={t("placeholder")}
        ariaLabel={ariaLabel}
        disabled={saving}
        autoFocus={Boolean(onCancel)}
        showToolbar={toolbarOpen}
        onEscape={onCancel}
        onDocChange={setDoc}
        onReady={(editor) => {
          editorRef.current = editor;
        }}
        onSubmitShortcut={() => void save()}
        onSearchTickets={searchTickets}
      />
      <InlineError message={error} />
      {showActions ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: only keeps the editor focused while a button is pressed
        <div className="flex items-center gap-1 px-1" onMouseDown={(event) => event.preventDefault()}>
          <ToolButton label={ti("formatting")} active={toolbarOpen} disabled={saving} onClick={() => setToolbarOpen((open) => !open)}>
            <Type className="size-4" />
          </ToolButton>
          <div className="flex-1" />
          {length > TODO_MAX_TEXT - 500 ? (
            <span
              className={length > TODO_MAX_TEXT ? "text-xs tabular-nums text-destructive" : "text-xs tabular-nums text-muted-foreground"}
            >
              {length}/{TODO_MAX_TEXT}
            </span>
          ) : null}
          {onCancel ? (
            <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
              {ti("cancel")}
            </Button>
          ) : null}
          <Button type="button" size="sm" disabled={!canSave || saving} aria-busy={saving || undefined} onClick={() => void save()}>
            {saving ? <Spinner className="size-3.5" /> : null}
            {submitLabel}
          </Button>
        </div>
      ) : null}
    </CommentComposerFrame>
  );
}
