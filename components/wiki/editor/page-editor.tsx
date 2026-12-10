"use client";

import { type Editor, EditorContent } from "@tiptap/react";
import { BubbleMenu, FloatingMenu } from "@tiptap/react/menus";
import { Bold, CircleDot, Info, Italic, Link2, ListTodo, Minus, Plus, SquareCode, Table2, Underline } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { ReadingColumn } from "@/components/wiki/reading-column";
import type { LinkEmbedData } from "@/lib/editor/link-embed";
import { cn } from "@/lib/utils";
import type { IssueChipData } from "./issue-node";
import { createSlashSuggestion } from "./slash-menu";
import { ToolButton } from "./tool-button";
import { type InsertCommand, InsertDropdown, WikiToolbar } from "./toolbar";
import { type UseWikiEditorOptions, useWikiEditor } from "./use-wiki-editor";

export type PageEditorProps = {
  content?: UseWikiEditorOptions["content"];
  placeholder?: string;
  /** Title block (rendered above the body, inside the reading column). */
  children?: React.ReactNode;
  /** Page tree shown beside the column when expanded (collapsed by default). */
  sidebar?: React.ReactNode;
  /** Actions at the right end of the toolbar (saved state, Discard, Close, Publish). */
  toolbarRight?: React.ReactNode;
  onChange?: (html: string) => void;
  onReady?: (editor: Editor) => void;
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Opens the caller's issue picker; resolves with the picked issue or null on cancel. */
  onPickIssue?: () => Promise<IssueChipData | null>;
  /** Fetches link-embed metadata for pasted bare URLs; null passes the URL through as text. */
  onFetchLinkEmbed?: (url: string) => Promise<LinkEmbedData | null>;
  onAiAssist?: (currentText: string) => void;
  aiLabel?: string;
  className?: string;
};

/**
 * The Confluence-style wiki page editor: one sticky toolbar, the title and
 * body in the same 760px reading column as the published view, block
 * insertion through "+ Insert" or the `+` on empty lines.
 */
export function PageEditor({
  content,
  placeholder,
  children,
  sidebar,
  toolbarRight,
  onChange,
  onReady,
  onUploadImage,
  onPickIssue,
  onFetchLinkEmbed,
  onAiAssist,
  aiLabel,
  className,
}: PageEditorProps) {
  const te = useTranslations("editor");
  const [fullWidth, setFullWidth] = React.useState(false);
  const [treeOpen, setTreeOpen] = React.useState(false);
  const [linkOpen, setLinkOpen] = React.useState(false);

  const insertCommands: InsertCommand[] = [
    {
      id: "panel",
      title: te("insertPanel"),
      icon: Info,
      run: (current) =>
        current
          .chain()
          .focus()
          .insertContent({ type: "panel", attrs: { kind: "info" }, content: [{ type: "paragraph" }] })
          .run(),
    },
    {
      id: "table",
      title: te("insertTable"),
      icon: Table2,
      run: (current) => current.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run(),
    },
    ...(onPickIssue
      ? [
          {
            id: "issue",
            title: te("insertIssue"),
            icon: CircleDot,
            run: (current: Editor) => {
              void onPickIssue().then((chip) => {
                if (chip) current.chain().focus().insertContent({ type: "issue", attrs: chip }).run();
              });
            },
          },
        ]
      : []),
    {
      id: "codeBlock",
      title: te("codeBlock"),
      icon: SquareCode,
      run: (current) => current.chain().focus().toggleCodeBlock().run(),
    },
    {
      id: "divider",
      title: te("insertDivider"),
      icon: Minus,
      run: (current) => current.chain().focus().setHorizontalRule().run(),
    },
    {
      id: "taskList",
      title: te("taskList"),
      icon: ListTodo,
      run: (current) => current.chain().focus().toggleTaskList().run(),
    },
  ];

  // The slash extension is created once; it reads the latest command list
  // (with current translations) through a ref.
  const commandsRef = React.useRef(insertCommands);
  commandsRef.current = insertCommands;
  const slashExtension = React.useMemo(() => createSlashSuggestion(() => commandsRef.current), []);
  const editor = useWikiEditor({
    content,
    placeholder,
    onChange,
    onReady,
    onUploadImage,
    onPasteUrl: onFetchLinkEmbed,
    extraExtensions: [slashExtension],
  });

  if (!editor) {
    return (
      <div
        data-slot="page-editor"
        className={cn("flex items-center gap-2 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground", className)}
      >
        <Spinner /> {te("loading")}
      </div>
    );
  }

  return (
    <div data-slot="page-editor" className={cn("flex min-w-0 flex-col", className)}>
      <WikiToolbar
        editor={editor}
        insertCommands={insertCommands}
        onUploadImage={onUploadImage}
        onAiAssist={onAiAssist}
        aiLabel={aiLabel}
        fullWidth={fullWidth}
        onToggleFullWidth={() => setFullWidth((open) => !open)}
        treeOpen={sidebar ? treeOpen : undefined}
        onToggleTree={sidebar ? () => setTreeOpen((open) => !open) : undefined}
        linkOpen={linkOpen}
        onLinkOpenChange={setLinkOpen}
        rightSlot={toolbarRight}
      />

      <div className="flex min-w-0 gap-5">
        {sidebar && treeOpen ? <aside className="hidden w-48 shrink-0 pt-6 lg:block">{sidebar}</aside> : null}

        <div className="min-w-0 flex-1">
          <ReadingColumn className={fullWidth ? "max-w-none" : undefined}>
            {children}
            <EditorContent editor={editor} aria-label={te("contentAria")} className="wiki-prose mt-2" />
          </ReadingColumn>
        </div>
      </div>

      <BubbleMenu editor={editor} className="z-50 flex gap-0.5 rounded-lg border border-border bg-popover p-1 shadow-md">
        <ToolButton label={te("bold")} active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold className="size-4" />
        </ToolButton>
        <ToolButton label={te("italic")} active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic className="size-4" />
        </ToolButton>
        <ToolButton
          label={te("underline")}
          active={editor.isActive("underline")}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline className="size-4" />
        </ToolButton>
        <ToolButton label={te("addLink")} active={editor.isActive("link")} onClick={() => setLinkOpen(true)}>
          <Link2 className="size-4" />
        </ToolButton>
      </BubbleMenu>

      <FloatingMenu
        editor={editor}
        className="z-30"
        shouldShow={({ editor: current }) => {
          const { selection } = current.state;
          if (!selection.empty) return false;
          const node = selection.$anchor.parent;
          return node.type.name === "paragraph" && node.content.size === 0;
        }}
      >
        <InsertDropdown editor={editor} commands={insertCommands}>
          <ToolButton label={te("insert")}>
            <Plus className="size-4" />
          </ToolButton>
        </InsertDropdown>
      </FloatingMenu>
    </div>
  );
}
