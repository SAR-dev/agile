"use client";

import { type Editor, EditorContent, Extension } from "@tiptap/react";
import { FloatingMenu } from "@tiptap/react/menus";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { WikiPageFrame } from "@/components/wiki/page-frame";
import type { LinkEmbedData } from "@/lib/editor/link-embed";
import { cn } from "@/lib/utils";
import { pageLinkIdsFromJson } from "@/lib/wiki/content";
import type { LinkablePage, PageLinkTarget } from "@/lib/wiki/page-links";
import { EditorBubbleMenu } from "./bubble-menu";
import { can, type EditorCapabilities, featureEnabled, resolveCapabilities } from "./capabilities";
import { insertCommandsFor } from "./insert-commands";
import type { IssueChipData } from "./issue-node";
import { createIssueSuggestion, type SearchIssues } from "./issue-suggest";
import { createMentionSuggestion, type SearchMembers } from "./mention-suggest";
import { insertPageLink, PageLinkTargetsContext } from "./page-link-node";
import { createPageLinkSuggestion } from "./page-link-suggest";
import { createSlashSuggestion } from "./slash-menu";
import { ToolButton } from "./tool-button";
import { EditorToolbar, InsertDropdown } from "./toolbar";
import type { SearchPages } from "./use-page-search";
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
  /** Page search behind `[[` and the page picker; the caller scopes it to the workspace. */
  onSearchPages?: SearchPages;
  /** Opens the page picker; resolves with the picked page or null on cancel. */
  onPickPage?: () => Promise<LinkablePage | null>;
  /** Resolves page-link ids in one batched call (the saved ones arrive pre-resolved). */
  onResolvePages?: (ids: string[]) => Promise<PageLinkTarget[]>;
  /** Labels for page links already in the starting document, keyed by page id. */
  initialPageLinks?: Record<string, PageLinkTarget>;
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
  onSearchPages,
  onPickPage: onPickPageProp,
  onResolvePages,
  initialPageLinks,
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
    searchPages: capabilities?.searchPages ?? Boolean(onSearchPages),
    fetchLinkEmbed: capabilities?.fetchLinkEmbed ?? Boolean(onFetchLinkEmbed),
    ai: capabilities?.ai ?? Boolean(onAiAssist),
  });
  const [fullWidth, setFullWidth] = React.useState(false);
  const [linkOpen, setLinkOpen] = React.useState(false);
  // Resolved page links: the server sends the saved ones, inserts resolve through onResolvePages.
  const [pageTargets, setPageTargets] = React.useState<ReadonlyMap<string, PageLinkTarget>>(
    () => new Map(Object.entries(initialPageLinks ?? {})),
  );
  // A page picked from the picker or `[[` already has its title: show it at once instead of a placeholder until the batched resolve returns.
  const rememberPage = React.useCallback((page: LinkablePage) => {
    setPageTargets((previous) => {
      if (previous.has(page.id)) return previous;
      const next = new Map(previous);
      next.set(page.id, { pageId: page.id, state: "ok", title: page.title, spaceKey: page.spaceKey, archived: false });
      return next;
    });
  }, []);
  const onPickPage = React.useMemo(
    () =>
      onPickPageProp
        ? async () => {
            const page = await onPickPageProp();
            if (page) rememberPage(page);
            return page;
          }
        : undefined,
    [onPickPageProp, rememberPage],
  );
  const pageTargetsRef = React.useRef(pageTargets);
  pageTargetsRef.current = pageTargets;
  const pickPageRef = React.useRef(onPickPage);
  pickPageRef.current = onPickPage;
  const searchPagesRef = React.useRef(onSearchPages);
  searchPagesRef.current = onSearchPages;

  const pageLinkShortcut = React.useMemo(
    () =>
      Extension.create({
        name: "pageLinkShortcut",
        addKeyboardShortcuts() {
          return {
            // Only while the editor has focus; the global command palette owns Mod-k elsewhere.
            "Mod-k": () => {
              const pick = pickPageRef.current;
              if (!pick) return false;
              void pick().then((page) => {
                if (page) insertPageLink(this.editor, page);
              });
              return true;
            },
          };
        },
      }),
    [],
  );

  const insertCommands = insertCommandsFor({
    capabilities: resolved,
    t: te,
    onUploadImage,
    onPickIssue,
    onPickPage,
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
  const pageLinkExtension = React.useMemo(
    () => createPageLinkSuggestion((query) => searchPagesRef.current?.(query) ?? Promise.resolve([]), rememberPage),
    [rememberPage],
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
      ...(featureEnabled(resolved, "pageLink") && onSearchPages ? [pageLinkExtension] : []),
      ...(featureEnabled(resolved, "pageLink") && onPickPage ? [pageLinkShortcut] : []),
    ],
    capabilities: resolved,
  });

  // Resolve links that arrived after the server render (inserted, pasted): one batched
  // request for every unknown id, debounced so typing does not re-scan the document.
  const requestedLinks = React.useRef(new Set<string>());
  React.useEffect(() => {
    if (!editor || !onResolvePages) return;
    const resolveMissing = () => {
      const ids = pageLinkIdsFromJson(editor.getJSON()).filter((id) => !pageTargetsRef.current.has(id) && !requestedLinks.current.has(id));
      if (ids.length === 0) return;
      for (const id of ids) requestedLinks.current.add(id);
      void onResolvePages(ids.slice(0, 500))
        .then((targets) => {
          if (targets.length === 0) return;
          setPageTargets((previous) => {
            const next = new Map(previous);
            for (const target of targets) next.set(target.pageId, target);
            return next;
          });
        })
        .catch(() => {
          for (const id of ids) requestedLinks.current.delete(id);
        });
    };
    let timer: number | undefined;
    const resolveSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(resolveMissing, 250);
    };
    resolveSoon();
    editor.on("update", resolveSoon);
    return () => {
      window.clearTimeout(timer);
      editor.off("update", resolveSoon);
    };
  }, [editor, onResolvePages]);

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
      <PageLinkTargetsContext.Provider value={pageTargets}>
        <WikiPageFrame fullWidth={fullWidth}>
          {children}
          <EditorContent editor={editor} aria-label={te("contentAria")} className="wiki-prose mt-2" />
        </WikiPageFrame>
      </PageLinkTargetsContext.Provider>

      <EditorBubbleMenu
        editor={editor}
        labels={{ bold: te("bold"), italic: te("italic"), underline: te("underline"), link: te("addLink") }}
        onLink={() => setLinkOpen(true)}
      />

      <FloatingMenu
        editor={editor}
        className="z-30"
        // Anchored to the caret: the default "right" placement put the + on top of the empty-line placeholder.
        options={{ placement: "left", offset: 8 }}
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
