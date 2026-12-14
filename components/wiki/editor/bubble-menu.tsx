"use client";

import type { Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Bold, Italic, Link2, Underline } from "lucide-react";
import { ToolButton } from "./tool-button";

/**
 * Selection bubble menu shared by the issue-description editor
 * (EditorShell) and the wiki page editor (PageEditor): bold/italic/link
 * always, underline where the consumer's toolbar offers it. Labels are
 * translated by the consumer (the two editors use different namespaces).
 */
export function EditorBubbleMenu({
  editor,
  labels,
  onLink,
}: {
  editor: Editor;
  labels: { bold: string; italic: string; link: string; underline?: string };
  onLink: () => void;
}) {
  return (
    <BubbleMenu editor={editor} className="z-50 flex gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-md">
      <ToolButton label={labels.bold} active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold className="size-4" />
      </ToolButton>
      <ToolButton label={labels.italic} active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic className="size-4" />
      </ToolButton>
      {labels.underline ? (
        <ToolButton
          label={labels.underline}
          active={editor.isActive("underline")}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline className="size-4" />
        </ToolButton>
      ) : null}
      <ToolButton label={labels.link} active={editor.isActive("link")} onClick={onLink}>
        <Link2 className="size-4" />
      </ToolButton>
    </BubbleMenu>
  );
}
