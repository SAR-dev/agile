"use client";

import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorBubbleMenu } from "@/components/wiki/editor/bubble-menu";
import { commentExtensions } from "@/components/wiki/editor/extensions";
import { createTicketSuggestion, type SearchTickets } from "@/components/wiki/editor/ticket-suggest";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/editor/validate-content";
import { cn } from "@/lib/utils";
import { CommentToolbar } from "./comment-toolbar";

export type MentionRange = { from: number; to: number };

type CommentEditorProps = {
  /** Initial document; the editor is uncontrolled after mount (remount via key to reset). */
  initialDoc?: EditorJson | Record<string, unknown> | null;
  placeholder: string;
  ariaLabel: string;
  compact?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  onDocChange: (doc: EditorJson) => void;
  /** Fires on selection/text changes; null query = no mention in progress. */
  onMentionChange?: (query: string | null, range: MentionRange | null) => void;
  onReady?: (editor: Editor | null) => void;
  /** Enter (compact replies) or Cmd/Ctrl+Enter submits. */
  onSubmitShortcut: () => void;
  /** Show the formatting row above the text (the composer's Aa toggle drives it). */
  showToolbar?: boolean;
  /** Escape outside the link form (compact composers use it to cancel). */
  onEscape?: () => void;
  /** Upload a pasted/dropped image file; return its download URL to insert inline. */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Told when a blur or crop replaces an image; delete the original after saving (`useRedactedOriginals`). */
  onImageRedacted?: (attachmentId: string) => void;
  /** Ticket search behind the `#` shortcut; the caller scopes it to the workspace. */
  onSearchTickets?: SearchTickets;
};

const MENTION_RE = /(^|\s)@([^\s]*)$/;

/**
 * Compact TipTap editor for comments: the agreed subset only (no headings,
 * underline, rules, tables or task lists — the server validator enforces
 * the same set). Paste/drop of images routes through `onUploadImage`.
 */
export function CommentEditor({
  initialDoc,
  placeholder,
  ariaLabel,
  compact = false,
  disabled = false,
  autoFocus = false,
  onDocChange,
  onMentionChange,
  onReady,
  onSubmitShortcut,
  onUploadImage,
  onImageRedacted,
  onSearchTickets,
  showToolbar = true,
  onEscape,
}: CommentEditorProps) {
  const t = useTranslations("tickets");
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [linkUrl, setLinkUrl] = React.useState("");
  const docChangeRef = React.useRef(onDocChange);
  docChangeRef.current = onDocChange;
  const mentionRef = React.useRef(onMentionChange);
  mentionRef.current = onMentionChange;
  const submitRef = React.useRef(onSubmitShortcut);
  submitRef.current = onSubmitShortcut;
  const uploadRef = React.useRef(onUploadImage);
  uploadRef.current = onUploadImage;
  const lastMentionRef = React.useRef<string | null>(null);
  const editorRef = React.useRef<Editor | null>(null);
  const linkOpenRef = React.useRef(linkOpen);
  linkOpenRef.current = linkOpen;
  const onEscapeRef = React.useRef(onEscape);
  onEscapeRef.current = onEscape;
  const searchTicketsRef = React.useRef(onSearchTickets);
  searchTicketsRef.current = onSearchTickets;
  const ticketExtension = React.useMemo(
    () => createTicketSuggestion((query) => searchTicketsRef.current?.(query) ?? Promise.resolve([])),
    [],
  );

  const detectMention = React.useCallback((editor: Editor) => {
    const { from } = editor.state.selection;
    const before = editor.state.doc.textBetween(0, from, "");
    const match = MENTION_RE.exec(before);
    const query = match ? (match[2] ?? "") : null;
    if (query === lastMentionRef.current) return;
    lastMentionRef.current = query;
    if (query === null) {
      mentionRef.current?.(null, null);
    } else {
      const start = from - (match?.[0].length ?? 0) + (match?.[1]?.length ?? 0);
      mentionRef.current?.(query, { from: start, to: from });
    }
  }, []);

  const editor = useEditor(
    {
      editable: !disabled,
      immediatelyRender: false,
      autofocus: autoFocus ? "end" : false,
      // The shared comment preset: same nodes as the full editor minus what a
      // comment cannot hold, so pasted blocks render the same everywhere.
      extensions: [...commentExtensions(placeholder), ...(onSearchTickets ? [ticketExtension] : [])],
      content: initialDoc ?? { type: "doc", content: [{ type: "paragraph" }] },
      editorProps: {
        attributes: {
          "aria-label": ariaLabel,
          class: cn(
            "comment-prose tiptap-comment max-h-[40vh] overflow-y-auto px-2 py-1 text-sm outline-none [&_.is-editor-empty:first-child::before]:content-[attr(data-placeholder)] [&_.is-editor-empty:first-child::before]:float-left [&_.is-editor-empty:first-child::before]:h-0 [&_.is-editor-empty:first-child::before]:text-muted-foreground [&_.is-editor-empty:first-child::before]:pointer-events-none",
            compact ? "min-h-8" : "min-h-9",
          ),
        },
        handlePaste: (_view, event) => takeImages(editorRef.current, event.clipboardData?.files, event),
        handleDrop: (_view, event) => takeImages(editorRef.current, event.dataTransfer?.files, event),
        handleKeyDown: (_view, event) => {
          if (event.key === "Escape" && !linkOpenRef.current && onEscapeRef.current) {
            event.preventDefault();
            onEscapeRef.current();
            return true;
          }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey || (compact && !event.shiftKey))) {
            event.preventDefault();
            submitRef.current();
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor: updated }) => {
        // Server actions cannot encode ProseMirror's null-prototype `attrs` (image src, link href).
        docChangeRef.current(plainEditorJson(updated));
        detectMention(updated);
      },
      onSelectionUpdate: ({ editor: updated }) => detectMention(updated),
    },
    // Editor is created once per mount; parents reset it by remounting (key).
    [],
  );
  editorRef.current = editor;

  React.useEffect(() => {
    onReady?.(editor);
  }, [editor, onReady]);

  React.useEffect(() => {
    if (editor && editor.isEditable === disabled) editor.setEditable(!disabled);
  }, [editor, disabled]);

  // Opening the formatting row must not take the caret away from the writing surface.
  const wasToolbarOpen = React.useRef(showToolbar);
  React.useEffect(() => {
    // On a back/forward restore this effect re-runs while the ref may hold the
    // destroyed wrapper; `commands` throws on a destroyed editor.
    if (!wasToolbarOpen.current && showToolbar) {
      const editor = editorRef.current;
      if (editor && !editor.isDestroyed) editor.commands.focus();
    }
    wasToolbarOpen.current = showToolbar;
  }, [showToolbar]);

  function takeImages(ed: Editor | null, files: FileList | null | undefined, event: ClipboardEvent | DragEvent): boolean {
    const editorInstance = ed;
    const images = Array.from(files ?? []).filter((file) => file.type.startsWith("image/"));
    const upload = uploadRef.current;
    if (images.length === 0 || !upload || !editorInstance) return false;
    event.preventDefault();
    void (async () => {
      for (const file of images) {
        try {
          const url = await upload(file);
          if (url) editorInstance.chain().focus().setImage({ src: url }).run();
        } catch {
          // uploadTicketFile errors surface through the composer's own handling
        }
      }
    })();
    return true;
  }

  const applyLink = () => {
    const current = editorRef.current;
    const href = linkUrl.trim();
    if (!current || !href || !/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(href) || href.startsWith("//")) return;
    current.chain().focus().setLink({ href }).run();
    setLinkOpen(false);
    setLinkUrl("");
  };

  if (!editor) return <div aria-hidden="true" className={compact ? "min-h-8" : "min-h-9"} />;

  return (
    <div className={cn("flex flex-col gap-1", disabled && "opacity-60")}>
      {showToolbar ? (
        <CommentToolbar
          editor={editor}
          disabled={disabled}
          onLinkToggle={() => (editor.isActive("link") ? editor.chain().focus().unsetLink().run() : setLinkOpen(true))}
        />
      ) : null}
      {linkOpen ? (
        <form
          className="flex items-center gap-1 px-1"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <Input
            aria-label={t("linkUrl")}
            placeholder={t("linkUrlPlaceholder")}
            value={linkUrl}
            autoFocus
            onChange={(event) => setLinkUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setLinkOpen(false);
            }}
            className="h-7 text-xs"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={!linkUrl.trim()}>
            {t("applyLink")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setLinkOpen(false);
              setLinkUrl("");
            }}
          >
            {t("cancel")}
          </Button>
        </form>
      ) : null}
      <EditorContent editor={editor} />
      <EditorBubbleMenu
        editor={editor}
        onUploadImage={onUploadImage}
        onImageRedacted={onImageRedacted}
        labels={{
          bold: t("formatBold"),
          italic: t("formatItalic"),
          strike: t("formatStrike"),
          code: t("formatCode"),
          link: t("addLink"),
        }}
        onLink={() => setLinkOpen(true)}
      />
    </div>
  );
}
