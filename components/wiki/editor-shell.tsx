"use client";

import { type Editor, EditorContent } from "@tiptap/react";
import {
  Bold,
  Code2,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTodo,
  Sparkles,
  SquareCode,
  Strikethrough,
  TextQuote,
  Unlink,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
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
  /** Shows an AI draft button in the toolbar and hands the editor text to the caller. */
  ai?: { enabled: boolean; label?: string; onGenerate: (currentText: string) => void };
  className?: string;
};

function ToolButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        active && "bg-primary-subtle text-primary-strong",
      )}
    >
      {children}
    </button>
  );
}

const CONTENT_STYLES = [
  "[&_.ProseMirror]:min-h-40 [&_.ProseMirror]:outline-none",
  "[&_.ProseMirror_p]:mb-2 [&_.ProseMirror_h2]:mb-2 [&_.ProseMirror_h2]:text-lg [&_.ProseMirror_h2]:font-semibold",
  "[&_.ProseMirror_h3]:mb-2 [&_.ProseMirror_h3]:text-base [&_.ProseMirror_h3]:font-semibold",
  "[&_.ProseMirror_ul]:mb-2 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-5",
  "[&_.ProseMirror_ol]:mb-2 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-5",
  "[&_.ProseMirror_ul[data-type='taskList']]:list-none [&_.ProseMirror_ul[data-type='taskList']]:pl-0",
  "[&_.ProseMirror_blockquote]:mb-2 [&_.ProseMirror_blockquote]:border-l-2 [&_.ProseMirror_blockquote]:border-border-strong [&_.ProseMirror_blockquote]:pl-3",
  "[&_.ProseMirror_code]:rounded-md [&_.ProseMirror_code]:bg-muted [&_.ProseMirror_code]:px-1 [&_.ProseMirror_code]:font-mono",
  "[&_.ProseMirror_pre]:mb-2 [&_.ProseMirror_pre]:rounded-lg [&_.ProseMirror_pre]:bg-muted [&_.ProseMirror_pre]:p-3 [&_.ProseMirror_pre]:font-mono",
  "[&_.ProseMirror_table]:mb-3 [&_.ProseMirror_table]:w-full [&_.ProseMirror_table]:border-collapse",
  "[&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-border [&_.ProseMirror_th]:px-2 [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-border [&_.ProseMirror_td]:px-2",
].join(" ");

export function EditorShell({
  content,
  placeholder,
  editable = true,
  onChange,
  onReady,
  onSave,
  onUploadImage,
  ai,
  className,
}: EditorShellProps) {
  const t = useTranslations("ai");
  const te = useTranslations("editor");
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const editor = useWikiEditor({ content, placeholder, editable, onChange, onReady, onSave, onUploadImage });
  const [showLink, setShowLink] = React.useState(false);
  const [linkValue, setLinkValue] = React.useState("");
  const [tooltip, setTooltip] = React.useState<{ top: number; left: number } | null>(null);

  React.useEffect(() => {
    if (!editor) return;
    const update = () => {
      const { from, to, empty } = editor.state.selection;
      if (empty) {
        setTooltip(null);
        return;
      }
      const start = editor.view.coordsAtPos(from);
      const end = editor.view.coordsAtPos(to);
      setTooltip({ top: start.top - 8, left: (start.left + end.left) / 2 });
    };
    editor.on("selectionUpdate", update);
    editor.on("transaction", update);
    return () => {
      editor.off("selectionUpdate", update);
      editor.off("transaction", update);
    };
  }, [editor]);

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
          <ToolButton label={te("addLink")} active={editor.isActive("link")} onClick={() => setShowLink((open) => !open)}>
            <Link2 className="size-4" />
          </ToolButton>
          <ToolButton label={te("removeLink")} onClick={() => editor.chain().focus().unsetLink().run()}>
            <Unlink className="size-4" />
          </ToolButton>
          <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
          <ToolButton label={te("insertImage")} onClick={() => imageInputRef.current?.click()}>
            <ImageIcon className="size-4" />
          </ToolButton>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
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
        className={cn("px-4 py-3 text-sm", CONTENT_STYLES)}
      />
      <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{te("footerHint")}</div>
      {tooltip ? (
        <div
          data-slot="editor-bubble-menu"
          role="toolbar"
          aria-label={te("selectionFormatting")}
          style={{ top: tooltip.top, left: tooltip.left }}
          className="fixed z-50 flex -translate-x-1/2 -translate-y-full items-center gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-md"
        >
          <ToolButton
            label={te("boldSelection")}
            active={editor.isActive("bold")}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold className="size-4" />
          </ToolButton>
          <ToolButton
            label={te("italicSelection")}
            active={editor.isActive("italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic className="size-4" />
          </ToolButton>
          <ToolButton label={te("linkSelection")} onClick={() => setShowLink(true)}>
            <Link2 className="size-4" />
          </ToolButton>
        </div>
      ) : null}
    </div>
  );
}
