"use client";

import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Code2, Heading2, Italic, Link2, List, ListOrdered, ListTodo, Unlink } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type EditorShellProps = {
  content?: string;
  placeholder?: string;
  onChange?: (html: string) => void;
  onReady?: (editor: Editor) => void;
  /**
   * When provided, pasted or dropped image files are uploaded through this
   * callback and inserted as inline images. Return the image URL, or null to
   * skip the insertion.
   */
  onUploadImage?: (file: File) => Promise<string | null>;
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
  placeholder = "Start writing, or type / for commands…",
  onChange,
  onReady,
  onUploadImage,
  className,
}: EditorShellProps) {
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const uploadImageRef = React.useRef(onUploadImage);
  uploadImageRef.current = onUploadImage;
  const editor: Editor | null = useEditor(
    {
      extensions: [StarterKit, Placeholder.configure({ placeholder }), TaskList, TaskItem.configure({ nested: true }), TableKit, Image],
      content: content ?? "",
      onUpdate: ({ editor: updated }) => onChangeRef.current?.(updated.getHTML()),
    },
    [],
  );
  const [showLink, setShowLink] = React.useState(false);
  const [linkValue, setLinkValue] = React.useState("");
  const [tooltip, setTooltip] = React.useState<{ top: number; left: number } | null>(null);
  const readyRef = React.useRef(onReady);
  readyRef.current = onReady;

  React.useEffect(() => {
    if (editor) readyRef.current?.(editor);
  }, [editor]);

  // Paste and drop of image files route through the uploader so the bytes are
  // stored as an attachment, then inserted by its signed download URL.
  React.useEffect(() => {
    if (!editor || !uploadImageRef.current) return;
    const insert = async (file: File) => {
      const url = await uploadImageRef.current?.(file);
      if (url) editor.chain().focus().setImage({ src: url }).run();
    };
    const onPaste = ({ event }: { event: ClipboardEvent }) => {
      const image = Array.from(event.clipboardData?.files ?? []).find((file) => file.type.startsWith("image/"));
      if (image) {
        event.preventDefault();
        void insert(image);
      }
    };
    const onDrop = ({ event }: { event: DragEvent }) => {
      const image = Array.from(event.dataTransfer?.files ?? []).find((file) => file.type.startsWith("image/"));
      if (image) {
        event.preventDefault();
        void insert(image);
      }
    };
    editor.on("paste", onPaste);
    editor.on("drop", onDrop);
    return () => {
      editor.off("paste", onPaste);
      editor.off("drop", onDrop);
    };
  }, [editor]);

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
        <Spinner /> Loading editor…
      </div>
    );
  }

  return (
    <div data-slot="editor-shell" className={cn("flex flex-col rounded-lg border border-border bg-card", className)}>
      <div data-slot="editor-toolbar" className="flex flex-wrap items-center gap-0.5 border-b border-border p-1.5">
        <ToolButton label="Bold" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold className="size-4" />
        </ToolButton>
        <ToolButton label="Italic" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic className="size-4" />
        </ToolButton>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
        <ToolButton
          label="Heading 2"
          active={editor.isActive("heading", { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="size-4" />
        </ToolButton>
        <ToolButton
          label="Bullet list"
          active={editor.isActive("bulletList")}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="size-4" />
        </ToolButton>
        <ToolButton
          label="Numbered list"
          active={editor.isActive("orderedList")}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered className="size-4" />
        </ToolButton>
        <ToolButton label="Task list" active={editor.isActive("taskList")} onClick={() => editor.chain().focus().toggleTaskList().run()}>
          <ListTodo className="size-4" />
        </ToolButton>
        <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
        <ToolButton label="Code block" active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
          <Code2 className="size-4" />
        </ToolButton>
        <ToolButton label="Add link" active={editor.isActive("link")} onClick={() => setShowLink((open) => !open)}>
          <Link2 className="size-4" />
        </ToolButton>
        <ToolButton label="Remove link" onClick={() => editor.chain().focus().unsetLink().run()}>
          <Unlink className="size-4" />
        </ToolButton>
      </div>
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
            aria-label="Link URL"
            placeholder="Paste a link…"
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            className="h-7 max-w-64"
          />
          <Button type="submit" size="sm">
            Apply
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
            Remove
          </Button>
        </form>
      ) : null}
      <EditorContent editor={editor} aria-label="Page content" className={cn("px-4 py-3 text-sm", CONTENT_STYLES)} />
      <div className="flex items-center gap-1.5 border-t border-border px-3 py-2 text-xs text-muted-foreground">
        <Kbd>/</Kbd>
        for commands · select text for quick formatting
      </div>
      {tooltip ? (
        <div
          data-slot="editor-bubble-menu"
          role="toolbar"
          aria-label="Selection formatting"
          style={{ top: tooltip.top, left: tooltip.left }}
          className="fixed z-50 flex -translate-x-1/2 -translate-y-full items-center gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-md"
        >
          <ToolButton label="Bold selection" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
            <Bold className="size-4" />
          </ToolButton>
          <ToolButton
            label="Italic selection"
            active={editor.isActive("italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic className="size-4" />
          </ToolButton>
          <ToolButton label="Link selection" onClick={() => setShowLink(true)}>
            <Link2 className="size-4" />
          </ToolButton>
        </div>
      ) : null}
    </div>
  );
}
