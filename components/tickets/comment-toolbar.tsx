"use client";

import { type Editor, useEditorState } from "@tiptap/react";
import { Bold, Code, Italic, Link2, List, ListOrdered, type LucideIcon, SquareCode, Strikethrough, TextQuote, Unlink } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { ToolButton, ToolSeparator } from "@/components/wiki/editor/tool-button";

/** Bare icons: no box or padding, only the colour changes. The pseudo-element keeps a 28px hit area. */
const BARE_TOOL = "relative size-auto rounded-sm bg-transparent hover:bg-transparent md:size-auto before:absolute before:-inset-1.5";

type FormatTool = { key: string; label: string; icon: LucideIcon; active?: boolean; run: () => void };

export function CommentToolbar({ editor, disabled, onLinkToggle }: { editor: Editor; disabled: boolean; onLinkToggle: () => void }) {
  const t = useTranslations("tickets");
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

  // One row that never wraps: on a phone it scrolls sideways. The right padding sits under the
  // fade, so at the end of the scroll the last button is fully visible.
  return (
    <div
      className="flex flex-nowrap items-center gap-3 overflow-x-auto py-1.5 pr-6 pl-1.5 [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
              className={BARE_TOOL}
            >
              <Icon className="size-4" />
            </ToolButton>
          ))}
        </React.Fragment>
      ))}
    </div>
  );
}
