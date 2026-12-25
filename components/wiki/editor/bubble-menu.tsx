"use client";

import type { Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Bold, Code, ImageUp, Italic, Link2, Strikethrough, Underline } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { AnnotateDialog, type UploadImage } from "./annotate-dialog";
import { ToolButton } from "./tool-button";

/**
 * Selection bubble menu shared by the ticket-description editor
 * (EditorShell) and the wiki page editor (PageEditor): bold/italic/link
 * always, underline where the consumer's toolbar offers it. Labels are
 * translated by the consumer (the two editors use different namespaces).
 */
export function EditorBubbleMenu({
  editor,
  labels,
  onLink,
  onUploadImage,
  onImageRedacted,
}: {
  editor: Editor;
  labels: { bold: string; italic: string; link: string; underline?: string; strike?: string; code?: string };
  onLink: () => void;
  /** Stores an annotated copy. Without it, images cannot be annotated here. */
  onUploadImage?: UploadImage;
  onImageRedacted?: (attachmentId: string) => void;
}) {
  const te = useTranslations("editor");
  const [annotating, setAnnotating] = React.useState<string | null>(null);
  return (
    <>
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
        {labels.strike ? (
          <ToolButton label={labels.strike} active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}>
            <Strikethrough className="size-4" />
          </ToolButton>
        ) : null}
        {labels.code ? (
          <ToolButton label={labels.code} active={editor.isActive("code")} onClick={() => editor.chain().focus().toggleCode().run()}>
            <Code className="size-4" />
          </ToolButton>
        ) : null}
        <ToolButton label={labels.link} active={editor.isActive("link")} onClick={onLink}>
          <Link2 className="size-4" />
        </ToolButton>
        {onUploadImage && editor.isActive("image") ? (
          <ToolButton label={te("annotate")} onClick={() => setAnnotating(editor.getAttributes("image").src)}>
            <ImageUp className="size-4" />
          </ToolButton>
        ) : null}
      </BubbleMenu>
      {annotating && onUploadImage ? (
        <AnnotateDialog
          editor={editor}
          src={annotating}
          onUpload={onUploadImage}
          onRedacted={onImageRedacted}
          onClose={() => setAnnotating(null)}
        />
      ) : null}
    </>
  );
}
