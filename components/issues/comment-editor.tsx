"use client";

import { type Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { Bold, Code, Italic, Link2, List, ListOrdered, type LucideIcon, SquareCode, Strikethrough, TextQuote, Unlink } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorBubbleMenu } from "@/components/wiki/editor/bubble-menu";
import { commentExtensions } from "@/components/wiki/editor/extensions";
import { createIssueSuggestion, type SearchIssues } from "@/components/wiki/editor/issue-suggest";
import { ToolButton, ToolSeparator } from "@/components/wiki/editor/tool-button";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/editor/validate-content";
import { cn } from "@/lib/utils";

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
  /** Show the formatting row (the composer's Aa toggle drives it). */
  showToolbar?: boolean;
  /** Escape outside the link form (compact composers use it to cancel). */
  onEscape?: () => void;
  /** Upload a pasted/dropped image file; return its download URL to insert inline. */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Issue search behind the `#` shortcut; the caller scopes it to the workspace. */
  onSearchIssues?: SearchIssues;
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
  onSearchIssues,
  showToolbar = true,
  onEscape,
}: CommentEditorProps) {
  const t = useTranslations("issues");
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
  const searchIssuesRef = React.useRef(onSearchIssues);
  searchIssuesRef.current = onSearchIssues;
  const issueExtension = React.useMemo(() => createIssueSuggestion((query) => searchIssuesRef.current?.(query) ?? Promise.resolve([])), []);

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
      extensions: [...commentExtensions(placeholder), ...(onSearchIssues ? [issueExtension] : [])],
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
    if (!wasToolbarOpen.current && showToolbar) editorRef.current?.commands.focus();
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
          // uploadIssueFile errors surface through the composer's own handling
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
      <EditorContent editor={editor} />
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
      <EditorBubbleMenu
        editor={editor}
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

type FormatTool = { key: string; label: string; icon: LucideIcon; active?: boolean; run: () => void };

function CommentToolbar({ editor, disabled, onLinkToggle }: { editor: Editor; disabled: boolean; onLinkToggle: () => void }) {
  const t = useTranslations("issues");
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      strike: current.isActive("strike"),
      code: current.isActive("code"),
      link: current.isActive("link"),
      bulletList: current.isActive("bulletList"),
      orderedList: current.isActive("orderedList"),
      blockquote: current.isActive("blockquote"),
      codeBlock: current.isActive("codeBlock"),
    }),
  });
  const chain = () => editor.chain().focus();
  // Grouped like the report's toolbar: inline marks, blocks, then the link.
  const groups: FormatTool[][] = [
    [
      { key: "bold", label: t("formatBold"), icon: Bold, active: state?.bold, run: () => chain().toggleBold().run() },
      { key: "italic", label: t("formatItalic"), icon: Italic, active: state?.italic, run: () => chain().toggleItalic().run() },
      { key: "strike", label: t("formatStrike"), icon: Strikethrough, active: state?.strike, run: () => chain().toggleStrike().run() },
      { key: "code", label: t("formatCode"), icon: Code, active: state?.code, run: () => chain().toggleCode().run() },
    ],
    [
      {
        key: "bulletList",
        label: t("formatBulletList"),
        icon: List,
        active: state?.bulletList,
        run: () => chain().toggleBulletList().run(),
      },
      {
        key: "orderedList",
        label: t("formatOrderedList"),
        icon: ListOrdered,
        active: state?.orderedList,
        run: () => chain().toggleOrderedList().run(),
      },
      {
        key: "blockquote",
        label: t("formatQuote"),
        icon: TextQuote,
        active: state?.blockquote,
        run: () => chain().toggleBlockquote().run(),
      },
      {
        key: "codeBlock",
        label: t("formatCodeBlock"),
        icon: SquareCode,
        active: state?.codeBlock,
        run: () => chain().toggleCodeBlock().run(),
      },
    ],
    [
      {
        key: "link",
        label: state?.link ? t("removeLink") : t("addLink"),
        icon: state?.link ? Unlink : Link2,
        active: state?.link,
        run: onLinkToggle,
      },
    ],
  ];

  /** Arrow keys walk the toolbar like one widget; Tab enters and leaves it. */
  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
    if (buttons.length === 0) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : event.key === "ArrowRight"
            ? (current + 1 + buttons.length) % buttons.length
            : (current - 1 + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next]?.focus();
  };

  return (
    <div
      className="flex flex-nowrap items-center gap-0.5 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      role="toolbar"
      aria-label={t("formatting")}
      onKeyDown={moveFocus}
    >
      {groups.map((group, groupIndex) => (
        <React.Fragment key={group[0]?.key ?? groupIndex}>
          {groupIndex > 0 ? <ToolSeparator /> : null}
          {group.map(({ key, label, icon: Icon, active, run }, index) => (
            <ToolButton
              key={key}
              label={label}
              active={active === true}
              disabled={disabled}
              tabIndex={groupIndex === 0 && index === 0 ? 0 : -1}
              onClick={run}
            >
              <Icon className="size-4" />
            </ToolButton>
          ))}
        </React.Fragment>
      ))}
    </div>
  );
}
