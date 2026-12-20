"use client";

import { type Editor, EditorContent, useEditorState } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { EditorBubbleMenu } from "@/components/wiki/editor/bubble-menu";
import { can, type EditorCapabilities, resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { insertCommandsFor } from "@/components/wiki/editor/insert-commands";
import type { IssueChipData } from "@/components/wiki/editor/issue-node";
import { createIssueSuggestion, type SearchIssues } from "@/components/wiki/editor/issue-suggest";
import { createMentionSuggestion, type SearchMembers } from "@/components/wiki/editor/mention-suggest";
import { createSlashSuggestion } from "@/components/wiki/editor/slash-menu";
import { EditorToolbar } from "@/components/wiki/editor/toolbar";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import type { LinkEmbedData } from "@/lib/editor/link-embed";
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
  /** Issue search behind the `#` shortcut; the caller scopes it to the workspace. */
  onSearchIssues?: SearchIssues;
  /** Opens the caller's issue picker for the toolbar's issue-chip control. */
  onPickIssue?: () => Promise<IssueChipData | null>;
  /** Fetches link-embed metadata for pasted bare URLs; null passes the URL through as text. */
  onFetchLinkEmbed?: (url: string) => Promise<LinkEmbedData | null>;
  /** Shows an AI draft button in the toolbar and hands the editor text to the caller. */
  ai?: { enabled: boolean; label?: string; onGenerate: (currentText: string) => void };
  className?: string;
  /**
   * Shown instead of the (empty) document while the shell is read-only, for example a "Add a description"
   * prompt. The editor stays mounted behind it, so switching to editing keeps one editor instance.
   */
  emptyFallback?: React.ReactNode;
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
  onSearchIssues,
  onPickIssue,
  onFetchLinkEmbed,
  ai,
  className,
  emptyFallback,
  capabilities,
}: EditorShellProps) {
  const t = useTranslations("ai");
  const te = useTranslations("editor");
  const resolved = resolveCapabilities({
    ...capabilities,
    upload: capabilities?.upload ?? Boolean(onUploadImage),
    searchIssues: capabilities?.searchIssues ?? Boolean(onSearchIssues),
    searchMembers: capabilities?.searchMembers ?? Boolean(onSearchMembers),
    fetchLinkEmbed: capabilities?.fetchLinkEmbed ?? Boolean(onFetchLinkEmbed),
    ai: capabilities?.ai ?? Boolean(ai?.enabled),
  });
  const searchMembersRef = React.useRef(onSearchMembers);
  searchMembersRef.current = onSearchMembers;
  const mentionExtension = React.useMemo(
    () => createMentionSuggestion((query) => searchMembersRef.current?.(query) ?? Promise.resolve([])),
    [],
  );
  const searchIssuesRef = React.useRef(onSearchIssues);
  searchIssuesRef.current = onSearchIssues;
  const issueExtension = React.useMemo(() => createIssueSuggestion((query) => searchIssuesRef.current?.(query) ?? Promise.resolve([])), []);
  const insertCommands = insertCommandsFor({ capabilities: resolved, t: te, onUploadImage, onPickIssue });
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
  const editor = useWikiEditor({
    content,
    placeholder,
    editable,
    onChange,
    onReady,
    onSave,
    onUploadImage,
    onPasteUrl: can(resolved, "fetchLinkEmbed") ? onFetchLinkEmbed : undefined,
    extraExtensions: [
      slashExtension,
      ...(can(resolved, "searchIssues") ? [issueExtension] : []),
      ...(can(resolved, "searchMembers") ? [mentionExtension] : []),
    ],
    capabilities: resolved,
  });
  // Re-render on every transaction so toolbar `isActive` states stay current.
  useEditorState({ editor, selector: ({ transactionNumber }) => transactionNumber });
  const [showLink, setShowLink] = React.useState(false);

  if (!editor) {
    return (
      <div
        data-slot="editor-shell"
        className={cn(
          "flex items-center gap-2 text-sm text-muted-foreground",
          editable ? "rounded-lg border border-border bg-card p-4" : "py-2",
          className,
        )}
      >
        <Spinner /> {te("loading")}
      </div>
    );
  }

  // Reading is plain content on the page: no box, no toolbar, no footer. The bordered editor chrome is for editing.
  const showFallback = !editable && emptyFallback !== undefined && editor.isEmpty;
  return (
    <div
      data-slot="editor-shell"
      data-editable={editable || undefined}
      className={cn("flex flex-col", editable && "rounded-lg border border-border bg-card", className)}
    >
      {editable ? (
        <EditorToolbar
          editor={editor}
          capabilities={resolved}
          insertCommands={insertCommands}
          onUploadImage={onUploadImage}
          onPickIssue={onPickIssue}
          onAiAssist={ai?.enabled ? ai.onGenerate : undefined}
          aiLabel={ai?.label ?? t("draft.button")}
          linkOpen={showLink}
          onLinkOpenChange={setShowLink}
        />
      ) : null}
      {showFallback ? emptyFallback : null}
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
        className={cn("wiki-prose", editable && "px-4 py-3", showFallback && "hidden")}
      />
      {editable ? <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{te("footerHint")}</div> : null}
      <EditorBubbleMenu
        editor={editor}
        labels={{ bold: te("boldSelection"), italic: te("italicSelection"), link: te("linkSelection") }}
        onLink={() => setShowLink(true)}
      />
    </div>
  );
}
