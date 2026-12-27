"use client";

import { type Editor, EditorContent, useEditorState } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { EditorBubbleMenu } from "@/components/wiki/editor/bubble-menu";
import { can, type EditorCapabilities, resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { insertCommandsFor } from "@/components/wiki/editor/insert-commands";
import { createMentionSuggestion, type SearchMembers } from "@/components/wiki/editor/mention-suggest";
import { createSlashSuggestion } from "@/components/wiki/editor/slash-menu";
import type { TicketChipData } from "@/components/wiki/editor/ticket-node";
import { createTicketSuggestion, type SearchTickets } from "@/components/wiki/editor/ticket-suggest";
import { EditorToolbar } from "@/components/wiki/editor/toolbar";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import type { LinkEmbedData } from "@/lib/editor/link-embed";
import type { EditorJson } from "@/lib/tickets/description";
import { cn } from "@/lib/utils";

export type { EditorJson };

export type EditorShellProps = {
  /** TipTap takes the stored document JSON directly — HTML round-trips lose marks. */
  content?: string | EditorJson;
  placeholder?: string;
  /** `false` renders the read-only view: no typing, links still clickable. Unless `variant` says otherwise, that view is plain content with no box. */
  editable?: boolean;
  /**
   * `plain` is content on the page (no box, toolbar or footer); `field` is the bordered editor chrome.
   * Defaults to `field` while editable and `plain` while read-only. A form that locks its editor while
   * it submits passes `field`, so the box does not collapse for the moment it is disabled.
   */
  variant?: "plain" | "field";
  onChange?: (html: string) => void;
  onReady?: (editor: Editor) => void;
  /** Ctrl/Cmd+Enter. Wired to the ticket page's Save. */
  onSave?: () => void;
  /**
   * When provided, pasted or dropped image files are uploaded through this
   * callback and inserted as inline images. Return the image URL, or null to
   * skip the insertion.
   */
  onUploadImage?: (file: File) => Promise<string | null>;
  /** Told when a blur or crop replaces an image; delete the original after saving (`useRedactedOriginals`). */
  onImageRedacted?: (attachmentId: string) => void;
  /** Member search behind the `@` picker; the caller scopes it to the workspace. */
  onSearchMembers?: SearchMembers;
  /** Ticket search behind the `#` shortcut; the caller scopes it to the workspace. */
  onSearchTickets?: SearchTickets;
  /** Opens the caller's ticket picker for the toolbar's ticket-chip control. */
  onPickTicket?: () => Promise<TicketChipData | null>;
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
  /** Overrides the framed editor's footer hint (for example when uploads are disabled). */
  footerHint?: string;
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
  variant,
  onChange,
  onReady,
  onSave,
  onUploadImage,
  onImageRedacted,
  onSearchMembers,
  onSearchTickets,
  onPickTicket,
  onFetchLinkEmbed,
  ai,
  className,
  emptyFallback,
  footerHint,
  capabilities,
}: EditorShellProps) {
  const t = useTranslations("ai");
  const te = useTranslations("editor");
  const framed = (variant ?? (editable ? "field" : "plain")) === "field";
  const resolved = resolveCapabilities({
    ...capabilities,
    upload: capabilities?.upload ?? Boolean(onUploadImage),
    searchTickets: capabilities?.searchTickets ?? Boolean(onSearchTickets),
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
  const searchTicketsRef = React.useRef(onSearchTickets);
  searchTicketsRef.current = onSearchTickets;
  const ticketExtension = React.useMemo(
    () => createTicketSuggestion((query) => searchTicketsRef.current?.(query) ?? Promise.resolve([])),
    [],
  );
  const insertCommands = insertCommandsFor({ capabilities: resolved, t: te, onUploadImage, onPickTicket });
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
      ...(can(resolved, "searchTickets") ? [ticketExtension] : []),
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
          framed ? "rounded-lg border border-border bg-card p-4" : "py-2",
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
      data-framed={framed || undefined}
      className={cn("flex flex-col", framed && "rounded-lg border border-border bg-card", className)}
    >
      {framed ? (
        <EditorToolbar
          editor={editor}
          capabilities={resolved}
          insertCommands={insertCommands}
          onUploadImage={onUploadImage}
          onPickTicket={onPickTicket}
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
          // A framed editor is a form field (even while locked): never navigate away from it. Plain read-only
          // content does not handle clicks, so follow links ourselves.
          if (framed) return;
          const anchor = (event.target as HTMLElement).closest("a");
          const href = anchor?.getAttribute("href");
          if (!href) return;
          event.preventDefault();
          if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener");
          else window.location.assign(href);
        }}
        className={cn("wiki-prose", framed && "px-4 py-3", showFallback && "hidden")}
      />
      {framed ? (
        <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{footerHint ?? te("footerHint")}</div>
      ) : null}
      {/* Selecting text to copy it in the read view must not offer formatting. */}
      {editable ? (
        <EditorBubbleMenu
          editor={editor}
          onUploadImage={onUploadImage}
          onImageRedacted={onImageRedacted}
          labels={{ bold: te("boldSelection"), italic: te("italicSelection"), link: te("linkSelection") }}
          onLink={() => setShowLink(true)}
        />
      ) : null}
    </div>
  );
}
