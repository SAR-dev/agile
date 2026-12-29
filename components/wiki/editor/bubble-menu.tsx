"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Code,
  ImageUp,
  Italic,
  Link2,
  List,
  ListOrdered,
  MoreHorizontal,
  SquareCode,
  Strikethrough,
  TextQuote,
  Underline,
} from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AnnotateDialog, type UploadImage } from "./annotate-dialog";
import { TableControls } from "./table-controls";
import { ToolButton, ToolSeparator } from "./tool-button";
import { HIGHLIGHT_COLORS } from "./toolbar";

export type BubbleMenuLabels = {
  bold: string;
  italic: string;
  link: string;
  underline?: string;
  strike?: string;
  code?: string;
  bulletList?: string;
  orderedList?: string;
  blockquote?: string;
  codeBlock?: string;
  align?: { left: string; center: string; right: string; justify: string };
  highlight?: boolean;
};

const ALIGNMENTS = [
  ["left", AlignLeft],
  ["center", AlignCenter],
  ["right", AlignRight],
  ["justify", AlignJustify],
] as const;

/**
 * The floating formatting menu shown for a selection (and, in a table, for a
 * cursor): inline marks always, block tools and alignment/highlight when the
 * consumer offers them. This replaces the fixed toolbar as the editor's
 * formatting surface; block *inserts* live on the `+` menu instead. Labels
 * are translated by the consumer (the editors use different namespaces).
 */
export function EditorBubbleMenu({
  editor,
  labels,
  onLink,
  onUploadImage,
  onImageRedacted,
}: {
  editor: Editor;
  labels: BubbleMenuLabels;
  onLink: () => void;
  /** Stores an annotated copy. Without it, images cannot be annotated here. */
  onUploadImage?: UploadImage;
  /** Told when a blur or crop replaces an image; delete the original after saving (`useRedactedOriginals`). */
  onImageRedacted?: (attachmentId: string) => void;
}) {
  const te = useTranslations("editor");
  const [annotating, setAnnotating] = React.useState<string | null>(null);
  const { inTable, currentAlign } = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      inTable: current.isActive("table"),
      currentAlign: current.getAttributes("heading").textAlign ?? current.getAttributes("paragraph").textAlign ?? "left",
    }),
  });
  const blockTools = [
    labels.bulletList
      ? {
          label: labels.bulletList,
          icon: List,
          active: editor.isActive("bulletList"),
          run: () => editor.chain().focus().toggleBulletList().run(),
        }
      : null,
    labels.orderedList
      ? {
          label: labels.orderedList,
          icon: ListOrdered,
          active: editor.isActive("orderedList"),
          run: () => editor.chain().focus().toggleOrderedList().run(),
        }
      : null,
    labels.blockquote
      ? {
          label: labels.blockquote,
          icon: TextQuote,
          active: editor.isActive("blockquote"),
          run: () => editor.chain().focus().toggleBlockquote().run(),
        }
      : null,
    labels.codeBlock
      ? {
          label: labels.codeBlock,
          icon: SquareCode,
          active: editor.isActive("codeBlock"),
          run: () => editor.chain().focus().toggleCodeBlock().run(),
        }
      : null,
  ].filter((tool) => tool !== null);
  const hasOverflow = Boolean(labels.align || labels.highlight);
  return (
    <>
      <BubbleMenu
        editor={editor}
        shouldShow={({ editor: current, state }) => {
          const { from, to } = state.selection;
          return from !== to || current.isActive("table") || current.isActive("image");
        }}
        className="z-50 flex items-center gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-md"
      >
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
        {blockTools.length > 0 ? (
          <>
            <ToolSeparator />
            {blockTools.map(({ label, icon: Icon, active, run }) => (
              <ToolButton key={label} label={label} active={active} onClick={run}>
                <Icon className="size-4" />
              </ToolButton>
            ))}
          </>
        ) : null}
        {hasOverflow ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <ToolButton label={te("moreFormatting")}>
                <MoreHorizontal className="size-4" />
              </ToolButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {labels.align ? (
                <>
                  {ALIGNMENTS.map(([align, Icon]) => (
                    <DropdownMenuItem key={align} onSelect={() => editor.chain().focus().setTextAlign(align).run()}>
                      <Icon className="size-4" /> {labels.align?.[align]}
                      {currentAlign === align ? <Check className="ml-auto size-4" /> : null}
                    </DropdownMenuItem>
                  ))}
                </>
              ) : null}
              {labels.align && labels.highlight ? <DropdownMenuSeparator /> : null}
              {labels.highlight ? (
                <>
                  {HIGHLIGHT_COLORS.map(({ color, label }) => (
                    <DropdownMenuItem key={color} onSelect={() => editor.chain().focus().toggleHighlight({ color }).run()}>
                      <span aria-hidden="true" className="size-4 rounded-sm border" style={{ backgroundColor: color }} />
                      {te(label)}
                      {editor.isActive("highlight", { color }) ? <Check className="ml-auto size-4" /> : null}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem onSelect={() => editor.chain().focus().unsetHighlight().run()}>{te("clearHighlight")}</DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {onUploadImage && editor.isActive("image") ? (
          <ToolButton label={te("annotate")} onClick={() => setAnnotating(editor.getAttributes("image").src)}>
            <ImageUp className="size-4" />
          </ToolButton>
        ) : null}
        {inTable ? <TableControls editor={editor} /> : null}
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
