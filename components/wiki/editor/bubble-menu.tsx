"use client";

import { type Editor, isTextSelection, useEditorState } from "@tiptap/react";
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
import { EditorLinkForm } from "./link-form";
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
 * Kept outside the component on purpose: the React wrapper dispatches a
 * transaction whenever `shouldShow` changes identity, and this menu re-renders
 * on every transaction, so an inline function would loop.
 */
const shouldShowBubble: NonNullable<React.ComponentProps<typeof BubbleMenu>["shouldShow"]> = ({
  editor,
  element,
  view,
  state,
  from,
  to,
}) => {
  // Replacing Tiptap's default also drops its checks, so repeat them: editable, and focus in the text or the menu.
  // Its dropdowns are portaled next to it, inside the editor's parent.
  const focused = view.hasFocus() || element.contains(document.activeElement) || view.dom.parentElement?.contains(document.activeElement);
  if (!editor.isEditable || !focused) return false;
  // A caret inside a link or a table still needs the menu, to edit the link or the rows.
  if (editor.isActive("link") || editor.isActive("table")) return true;
  if (from === to) return false;
  return !isTextSelection(state.selection) || state.doc.textBetween(from, to).length > 0;
};

/** Left/Right wrap around, Home/End jump: the menu is one toolbar, not a row of Tab stops. */
function moveBetweenButtons(event: React.KeyboardEvent<HTMLElement>): void {
  const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
  const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const targets: Record<string, number> = {
    ArrowRight: current + 1,
    ArrowLeft: current - 1,
    Home: 0,
    End: buttons.length - 1,
  };
  const next = targets[event.key];
  if (next === undefined) return;
  event.preventDefault();
  buttons[(next + buttons.length) % buttons.length]?.focus();
}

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
  onUploadImage,
  onImageRedacted,
}: {
  editor: Editor;
  labels: BubbleMenuLabels;
  /** Stores an annotated copy. Without it, images cannot be annotated here. */
  onUploadImage?: UploadImage;
  /** Told when a blur or crop replaces an image; delete the original after saving (`useRedactedOriginals`). */
  onImageRedacted?: (attachmentId: string) => void;
}) {
  const te = useTranslations("editor");
  const [annotating, setAnnotating] = React.useState<string | null>(null);
  // Re-render on every transaction: the `isActive` reads below would otherwise go stale.
  useEditorState({ editor, selector: ({ transactionNumber }) => transactionNumber });
  const [linkOpen, setLinkOpen] = React.useState(false);
  // Moving the selection abandons the link being edited.
  React.useEffect(() => {
    const close = () => setLinkOpen(false);
    editor.on("selectionUpdate", close);
    return () => {
      editor.off("selectionUpdate", close);
    };
  }, [editor]);
  // Alt+F10 moves from the text into the menu; Tab keeps its editing meaning inside the editor.
  const menuRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const focusMenu = (event: KeyboardEvent) => {
      if (event.key !== "F10" || !event.altKey || !editor.isFocused || !menuRef.current?.isConnected) return;
      const first = menuRef.current.querySelector<HTMLButtonElement>("button:not([disabled])");
      if (!first) return;
      event.preventDefault();
      first.focus();
    };
    document.addEventListener("keydown", focusMenu);
    return () => document.removeEventListener("keydown", focusMenu);
  }, [editor]);
  const inTable = editor.isActive("table");
  const currentAlign = editor.getAttributes("heading").textAlign ?? editor.getAttributes("paragraph").textAlign ?? "left";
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
        ref={menuRef}
        editor={editor}
        shouldShow={shouldShowBubble}
        className="z-50 flex max-w-[calc(100vw-1rem)] items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-popover p-1 shadow-md"
      >
        {linkOpen ? (
          <div className="w-80 max-w-[calc(100vw-2rem)]">
            <EditorLinkForm
              editor={editor}
              onClose={() => {
                setLinkOpen(false);
                editor.commands.focus();
              }}
            />
          </div>
        ) : (
          <div
            role="toolbar"
            aria-label={te("toolbar")}
            aria-keyshortcuts="Alt+F10"
            className="flex items-center gap-0.5"
            onKeyDown={(event) => {
              // Keys from an open dropdown bubble here through its portal; they are not the toolbar's.
              if (!event.currentTarget.contains(event.target as Node)) return;
              if (event.key !== "Escape") return moveBetweenButtons(event);
              event.preventDefault();
              event.stopPropagation();
              editor.commands.focus();
            }}
          >
            <ToolButton label={labels.bold} active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
              <Bold className="size-4" />
            </ToolButton>
            <ToolButton
              label={labels.italic}
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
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
              <ToolButton
                label={labels.strike}
                active={editor.isActive("strike")}
                onClick={() => editor.chain().focus().toggleStrike().run()}
              >
                <Strikethrough className="size-4" />
              </ToolButton>
            ) : null}
            {labels.code ? (
              <ToolButton label={labels.code} active={editor.isActive("code")} onClick={() => editor.chain().focus().toggleCode().run()}>
                <Code className="size-4" />
              </ToolButton>
            ) : null}
            <ToolButton label={labels.link} active={editor.isActive("link")} onClick={() => setLinkOpen(true)}>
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
                {/* Back to the text, not the trigger (and never nowhere, which strands keyboard users). */}
                <DropdownMenuContent
                  // Portaled to the body it would blur the editor "away", hiding this menu and stranding the dropdown.
                  container={editor.view.dom.parentElement}
                  align="start"
                  onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    editor.commands.focus();
                  }}
                >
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
                      <DropdownMenuItem onSelect={() => editor.chain().focus().unsetHighlight().run()}>
                        {te("clearHighlight")}
                      </DropdownMenuItem>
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
          </div>
        )}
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
