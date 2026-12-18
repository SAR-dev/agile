"use client";

import { type Editor, EditorContent, useEditorState } from "@tiptap/react";
import {
  Bold,
  Code2,
  GitBranch,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListCollapse,
  ListOrdered,
  ListTodo,
  PenTool,
  Sparkles,
  SquareCode,
  Strikethrough,
  TextQuote,
  Unlink,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { fetchDiagramsUrl } from "@/components/issues/diagram-editor-frame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { AudioInsertButton } from "@/components/wiki/editor/audio-node";
import { EditorBubbleMenu } from "@/components/wiki/editor/bubble-menu";
import type { EditorCapabilities } from "@/components/wiki/editor/capabilities";
import { insertCollapsible } from "@/components/wiki/editor/collapsible-node";
import { insertDiagramBlock } from "@/components/wiki/editor/diagram-node";
import { createMentionSuggestion, type SearchMembers } from "@/components/wiki/editor/mention-suggest";
import { insertSketchBlock } from "@/components/wiki/editor/sketch-node";
import { setDiagramInsertLabel, setSketchInsertLabel } from "@/components/wiki/editor/slash-menu";
import { TableControls } from "@/components/wiki/editor/table-controls";
import { ToolButton } from "@/components/wiki/editor/tool-button";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import { VideoInsertButton } from "@/components/wiki/editor/video-node";
import type { EditorJson } from "@/lib/issues/description";
import { cn } from "@/lib/utils";

export type { EditorJson };

export type EditorShellProps = {
  /** TipTap takes the stored document JSON directly — HTML round-trips lose marks. */
  content?: string | EditorJson;
  placeholder?: string;
  /** `false` renders the read-only view: no toolbar, no typing, links still clickable. */
  editable?: boolean;
  onChange?: (html: string) => void;
  onReady?: (editor: Editor) => void;
  /** Ctrl/Cmd+Enter. Wired to the issue page's Save. */
  onSave?: () => void;
  /**
   * When provided, pasted or dropped image files are uploaded through this
   * callback and inserted as inline images. Return the image URL, or null to
   * skip the insertion.
   */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Member search behind the `@` picker; the caller scopes it to the workspace. */
  onSearchMembers?: SearchMembers;
  /** Shows an AI draft button in the toolbar and hands the editor text to the caller. */
  ai?: { enabled: boolean; label?: string; onGenerate: (currentText: string) => void };
  className?: string;
  /**
   * What this surface can do (see `capabilities.ts`). Omitted entries are
   * derived from the callbacks above, so existing call sites keep their
   * behaviour while the toolbar and menus read one shared answer.
   */
  capabilities?: Partial<EditorCapabilities>;
};

export function EditorShell({
  content,
  placeholder,
  editable = true,
  onChange,
  onReady,
  onSave,
  onUploadImage,
  onSearchMembers,
  ai,
  className,
  capabilities,
}: EditorShellProps) {
  const t = useTranslations("ai");
  const te = useTranslations("editor");
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const searchMembersRef = React.useRef(onSearchMembers);
  searchMembersRef.current = onSearchMembers;
  const mentionExtension = React.useMemo(
    () => createMentionSuggestion((query) => searchMembersRef.current?.(query) ?? Promise.resolve([])),
    [],
  );
  const editor = useWikiEditor({
    content,
    placeholder,
    editable,
    onChange,
    onReady,
    onSave,
    onUploadImage,
    extraExtensions: onSearchMembers ? [mentionExtension] : [],
    capabilities: {
      ...capabilities,
      searchMembers: capabilities?.searchMembers ?? Boolean(onSearchMembers),
      ai: capabilities?.ai ?? Boolean(ai?.enabled),
    },
  });
  // Re-render on every transaction so toolbar `isActive` states stay current.
  useEditorState({ editor, selector: ({ transactionNumber }) => transactionNumber });
  const [showLink, setShowLink] = React.useState(false);
  const [linkValue, setLinkValue] = React.useState("");

  // The slash menu is built outside React; hand it the localized diagram
  // label like WikiToolbar does on wiki pages.
  React.useEffect(() => {
    setDiagramInsertLabel(te("diagramInsert"));
    setSketchInsertLabel(te("sketchInsert"));
  }, [te]);

  const insertDiagram = async () => {
    if (!editor || !(await fetchDiagramsUrl())) {
      if (editor) toast.error(te("diagramUnconfiguredBody"));
      return;
    }
    insertDiagramBlock(editor);
  };

  if (!editor) {
    return (
      <div
        data-slot="editor-shell"
        className={cn("flex items-center gap-2 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground", className)}
      >
        <Spinner /> {te("loading")}
      </div>
    );
  }

  return (
    <div data-slot="editor-shell" className={cn("flex flex-col rounded-lg border border-border bg-card", className)}>
      {editable ? (
        <div data-slot="editor-toolbar" className="flex flex-wrap items-center gap-0.5 border-b border-border p-1.5">
          <ToolButton label={te("bold")} active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold className="size-4" />
          </ToolButton>
          <ToolButton label={te("italic")} active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic className="size-4" />
          </ToolButton>
          <ToolButton
            label={te("strikethrough")}
            active={editor.isActive("strike")}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="size-4" />
          </ToolButton>
          <ToolButton label={te("inlineCode")} active={editor.isActive("code")} onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code2 className="size-4" />
          </ToolButton>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
          <ToolButton
            label={te("heading2")}
            active={editor.isActive("heading", { level: 2 })}
            onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            <Heading2 className="size-4" />
          </ToolButton>
          <ToolButton
            label={te("bulletList")}
            active={editor.isActive("bulletList")}
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List className="size-4" />
          </ToolButton>
          <ToolButton
            label={te("numberedList")}
            active={editor.isActive("orderedList")}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered className="size-4" />
          </ToolButton>
          <ToolButton
            label={te("taskList")}
            active={editor.isActive("taskList")}
            onClick={() => editor.chain().focus().toggleTaskList().run()}
          >
            <ListTodo className="size-4" />
          </ToolButton>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
          <ToolButton
            label={te("quote")}
            active={editor.isActive("blockquote")}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <TextQuote className="size-4" />
          </ToolButton>
          <ToolButton
            label={te("codeBlock")}
            active={editor.isActive("codeBlock")}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          >
            <SquareCode className="size-4" />
          </ToolButton>
          <ToolButton label={te("insertCollapsible")} onClick={() => insertCollapsible(editor)}>
            <ListCollapse className="size-4" />
          </ToolButton>
          {editor.isActive("table") ? <TableControls editor={editor} /> : null}
          <ToolButton label={te("addLink")} active={editor.isActive("link")} onClick={() => setShowLink((open) => !open)}>
            <Link2 className="size-4" />
          </ToolButton>
          <ToolButton label={te("removeLink")} onClick={() => editor.chain().focus().unsetLink().run()}>
            <Unlink className="size-4" />
          </ToolButton>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
          {onUploadImage ? (
            <ToolButton label={te("diagramInsert")} onClick={() => void insertDiagram()}>
              <GitBranch className="size-4" />
            </ToolButton>
          ) : null}
          {onUploadImage ? (
            <ToolButton label={te("sketchInsert")} onClick={() => insertSketchBlock(editor)}>
              <PenTool className="size-4" />
            </ToolButton>
          ) : null}
          <ToolButton label={te("insertImage")} onClick={() => imageInputRef.current?.click()}>
            <ImageIcon className="size-4" />
          </ToolButton>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            aria-label={te("insertImage")}
            tabIndex={-1}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = "";
              void (async () => {
                for (const file of files) {
                  try {
                    const url = await onUploadImage?.(file);
                    if (url) editor.chain().focus().setImage({ src: url }).run();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : te("imageUploadFailed"));
                  }
                }
              })();
            }}
          />
          {onUploadImage ? <VideoInsertButton editor={editor} upload={onUploadImage} /> : null}
          {onUploadImage ? <AudioInsertButton editor={editor} upload={onUploadImage} /> : null}
          {ai?.enabled ? (
            <>
              <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
              <ToolButton label={ai.label ?? t("draft.button")} onClick={() => ai.onGenerate(editor.getText())}>
                <Sparkles className="size-4" />
              </ToolButton>
            </>
          ) : null}
        </div>
      ) : null}
      {showLink ? (
        <form
          className="flex flex-wrap items-center gap-2 border-b border-border bg-muted p-2"
          onSubmit={(event) => {
            event.preventDefault();
            const href = linkValue.trim();
            if (href) editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
            setShowLink(false);
            setLinkValue("");
          }}
        >
          <Input
            aria-label={te("linkUrl")}
            placeholder={te("linkPlaceholder")}
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            className="h-7 max-w-64"
          />
          <Button type="submit" size="sm">
            {te("apply")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              editor.chain().focus().unsetLink().run();
              setShowLink(false);
            }}
          >
            {te("remove")}
          </Button>
        </form>
      ) : null}
      <EditorContent
        editor={editor}
        aria-label={te("contentAria")}
        onClick={(event) => {
          // Read-only mode does not handle clicks, so follow links ourselves.
          if (editable) return;
          const anchor = (event.target as HTMLElement).closest("a");
          const href = anchor?.getAttribute("href");
          if (!href) return;
          event.preventDefault();
          if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener");
          else window.location.assign(href);
        }}
        className="wiki-prose px-4 py-3"
      />
      <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{te("footerHint")}</div>
      <EditorBubbleMenu
        editor={editor}
        labels={{ bold: te("boldSelection"), italic: te("italicSelection"), link: te("linkSelection") }}
        onLink={() => setShowLink(true)}
      />
    </div>
  );
}
