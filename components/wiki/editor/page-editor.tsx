"use client";

import { type Editor, EditorContent } from "@tiptap/react";
import { FloatingMenu } from "@tiptap/react/menus";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { WikiPageFrame } from "@/components/wiki/page-frame";
import type { LinkEmbedData } from "@/lib/editor/link-embed";
import { cn } from "@/lib/utils";
import { EditorBubbleMenu } from "./bubble-menu";
import { can, type EditorCapabilities, resolveCapabilities } from "./capabilities";
import { insertCommandsFor } from "./insert-commands";
import type { IssueChipData } from "./issue-node";
import { createIssueSuggestion, type SearchIssues } from "./issue-suggest";
import { createMentionSuggestion, type SearchMembers } from "./mention-suggest";
import { createSlashSuggestion } from "./slash-menu";
import { ToolButton } from "./tool-button";
import { EditorToolbar, InsertDropdown } from "./toolbar";
import { type UseWikiEditorOptions, useWikiEditor } from "./use-wiki-editor";

export type PageEditorProps = {
  editable?: boolean;
  content?: UseWikiEditorOptions["content"];
  placeholder?: string;
  /** Title block (rendered above the body, inside the reading column). */
  children?: React.ReactNode;
  /** Actions at the right end of the toolbar (saved state, Discard, Close, Publish). */
  toolbarRight?: React.ReactNode;
  onChange?: (html: string) => void;
  onReady?: (editor: Editor) => void;
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Opens the caller's issue picker; resolves with the picked issue or null on cancel. */
  onPickIssue?: () => Promise<IssueChipData | null>;
  /** Issue search behind the `#` shortcut; the caller scopes it to the workspace. */
  onSearchIssues?: SearchIssues;
  /** Member search behind the `@` picker; the caller scopes it to the workspace. */
  onSearchMembers?: SearchMembers;
  /** Fetches link-embed metadata for pasted bare URLs; null passes the URL through as text. */
  onFetchLinkEmbed?: (url: string) => Promise<LinkEmbedData | null>;
  onAiAssist?: (currentText: string) => void;
  aiLabel?: string;
  className?: string;
  /**
   * What this surface can do (see `capabilities.ts`). Omitted entries are
   * derived from the callbacks above; the toolbar, slash menu and bubble menu
   * read the same object instead of testing callbacks one by one.
   */
  capabilities?: Partial<EditorCapabilities>;
};

/**
 * The wiki page editor: one sticky single-row toolbar, the title and body in the
 * same page frame (760px column) as the published view, block insertion through
 * "+ Insert" or the `+` on empty lines. The page tree lives in the shell sidebar.
 */
export function PageEditor({
  editable = true,
  content,
  placeholder,
  children,
  toolbarRight,
  onChange,
  onReady,
  onUploadImage,
  onPickIssue,
  onSearchIssues,
  onSearchMembers,
  onFetchLinkEmbed,
  onAiAssist,
  aiLabel,
  className,
  capabilities,
}: PageEditorProps) {
  const te = useTranslations("editor");
  const resolved = resolveCapabilities({
    ...capabilities,
    upload: capabilities?.upload ?? Boolean(onUploadImage),
    searchIssues: capabilities?.searchIssues ?? Boolean(onSearchIssues),
    searchMembers: capabilities?.searchMembers ?? Boolean(onSearchMembers),
    fetchLinkEmbed: capabilities?.fetchLinkEmbed ?? Boolean(onFetchLinkEmbed),
    ai: capabilities?.ai ?? Boolean(onAiAssist),
  });
  const [fullWidth, setFullWidth] = React.useState(false);
  const [linkOpen, setLinkOpen] = React.useState(false);

  const insertCommands = insertCommandsFor({
    capabilities: resolved,
    t: te,
    onUploadImage,
    onPickIssue,
  });

  // The slash extension is created once; it reads the latest command list
  // (with current translations) through a ref.
  const commandsRef = React.useRef(insertCommands);
  commandsRef.current = insertCommands;
  const canUploadRef = React.useRef(Boolean(onUploadImage));
  canUploadRef.current = Boolean(onUploadImage);
  const slashExtension = React.useMemo(
    () =>
      createSlashSuggestion(
        () => commandsRef.current,
        () => canUploadRef.current,
      ),
    [],
  );
  const searchIssuesRef = React.useRef(onSearchIssues);
  searchIssuesRef.current = onSearchIssues;
  const issueExtension = React.useMemo(() => createIssueSuggestion((query) => searchIssuesRef.current?.(query) ?? Promise.resolve([])), []);
  const searchMembersRef = React.useRef(onSearchMembers);
  searchMembersRef.current = onSearchMembers;
  const mentionExtension = React.useMemo(
    () => createMentionSuggestion((query) => searchMembersRef.current?.(query) ?? Promise.resolve([])),
    [],
  );
  const editor = useWikiEditor({
    editable,
    content,
    placeholder,
    onChange,
    onReady,
    onUploadImage,
    onPasteUrl: can(resolved, "fetchLinkEmbed") ? onFetchLinkEmbed : undefined,
    extraExtensions: [
      slashExtension,
      ...(can(resolved, "searchIssues") ? [issueExtension] : []),
      ...(can(resolved, "searchMembers") ? [mentionExtension] : []),
    ],
    capabilities: resolved,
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
      <EditorToolbar
        editor={editor}
        capabilities={resolved}
        insertCommands={insertCommands}
        onUploadImage={onUploadImage}
        onPickIssue={onPickIssue}
        onAiAssist={onAiAssist}
        aiLabel={aiLabel}
        fullWidth={fullWidth}
        onToggleFullWidth={() => setFullWidth((open) => !open)}
        linkOpen={linkOpen}
        onLinkOpenChange={setLinkOpen}
        rightSlot={toolbarRight}
      />

      {/* Same frame as the published view, so the title and text start at the same x-position. */}
      <WikiPageFrame fullWidth={fullWidth}>
        {children}
        <EditorContent editor={editor} aria-label={te("contentAria")} className="wiki-prose mt-2" />
      </WikiPageFrame>

      <EditorBubbleMenu
        editor={editor}
        labels={{ bold: te("bold"), italic: te("italic"), underline: te("underline"), link: te("addLink") }}
        onLink={() => setLinkOpen(true)}
      />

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
