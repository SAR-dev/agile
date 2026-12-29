"use client";

import { type Editor, EditorContent } from "@tiptap/react";
import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { BlockPlusMenu } from "@/components/wiki/editor/block-plus-menu";
import { EditorBubbleMenu } from "@/components/wiki/editor/bubble-menu";
import { can, type EditorCapabilities, featureEnabled, resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { insertCommandsFor } from "@/components/wiki/editor/insert-commands";
import { EditorLinkForm } from "@/components/wiki/editor/link-form";
import { createMentionSuggestion, type SearchMembers } from "@/components/wiki/editor/mention-suggest";
import { createSlashSuggestion, diagramInsertCommand, sketchInsertCommand } from "@/components/wiki/editor/slash-menu";
import type { TicketChipData } from "@/components/wiki/editor/ticket-node";
import { createTicketSuggestion, type SearchTickets } from "@/components/wiki/editor/ticket-suggest";
import { ToolButton } from "@/components/wiki/editor/tool-button";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import type { LinkEmbedData } from "@/lib/editor/link-embed";
import type { EditorJson } from "@/lib/tickets/description";
import { cn } from "@/lib/utils";

export type { EditorJson };

export type EditorShellProps = {
  /** TipTap takes the stored document JSON directly — HTML round-trips lose marks. */
  content?: string | EditorJson;
  placeholder?: string;
  /** `false` renders the read-only view: no typing, links still clickable. Neither view has a box. */
  editable?: boolean;
  /**
   * `plain` is content on the page; `canvas` adds the floating writing menus (selection bubble and `+`).
   * Defaults to `canvas` while editable and `plain` while read-only. A form that locks its editor while
   * it submits passes `canvas`, so the menus do not disappear for the moment it is disabled.
   */
  variant?: "plain" | "canvas";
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
  /** Opens the caller's ticket picker for the insert menu's ticket-chip control. */
  onPickTicket?: () => Promise<TicketChipData | null>;
  /** Fetches link-embed metadata for pasted bare URLs; null passes the URL through as text. */
  onFetchLinkEmbed?: (url: string) => Promise<LinkEmbedData | null>;
  /** Shows an AI draft button above the editor and hands the editor text to the caller. */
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
   * behaviour while the floating menus read one shared answer.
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
  capabilities,
}: EditorShellProps) {
  const t = useTranslations("ai");
  const te = useTranslations("editor");
  const writing = (variant ?? (editable ? "canvas" : "plain")) === "canvas";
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
  // Keep the read-only empty prompt in sync without a second useEditorState
  // subscription (the bubble menu owns that one).
  const [isEmpty, setIsEmpty] = React.useState(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: content changes must resync the fallback prompt
  React.useEffect(() => {
    if (!editor) return;
    const sync = () => setIsEmpty(editor.isEmpty);
    sync();
    editor.on("update", sync);
    return () => {
      editor.off("update", sync);
    };
  }, [editor, content]);
  const [showLink, setShowLink] = React.useState(false);

  if (!editor) {
    return (
      <div data-slot="editor-shell" className={cn("flex items-center gap-2 py-2 text-sm text-muted-foreground", className)}>
        <Spinner /> {te("loading")}
      </div>
    );
  }

  // Reading and writing are both plain content on the page; writing adds the floating menus.
  const showFallback = !editable && emptyFallback !== undefined && isEmpty;
  const plusCommands = [
    ...insertCommands,
    ...(featureEnabled(resolved, "diagram") && onUploadImage ? [diagramInsertCommand, sketchInsertCommand] : []),
  ];
  return (
    <div
      data-slot="editor-shell"
      data-editable={editable || undefined}
      data-canvas={writing || undefined}
      className={cn("flex flex-col", className)}
    >
      {writing && ai?.enabled ? (
        <div className="flex justify-end px-2 py-1">
          <ToolButton label={ai.label ?? t("draft.button")} onClick={() => ai.onGenerate(editor.getText())}>
            <Sparkles className="size-4" />
          </ToolButton>
        </div>
      ) : null}
      {writing && showLink ? <EditorLinkForm editor={editor} onClose={() => setShowLink(false)} /> : null}
      {showFallback ? emptyFallback : null}
      <EditorContent
        editor={editor}
        aria-label={te("contentAria")}
        onClick={(event) => {
          // A writing surface (even while locked) never navigates away. Plain read-only content does not
          // handle clicks, so follow links ourselves.
          if (writing) return;
          const anchor = (event.target as HTMLElement).closest("a");
          const href = anchor?.getAttribute("href");
          if (!href) return;
          event.preventDefault();
          if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener");
          else window.location.assign(href);
        }}
        className={cn("wiki-prose", writing && "mt-2", showFallback && "hidden")}
      />
      {/* Selecting text to copy it in the read view must not offer formatting. */}
      {editable ? (
        <>
          {writing ? <BlockPlusMenu editor={editor} commands={plusCommands} label={te("insert")} /> : null}
          <EditorBubbleMenu
            editor={editor}
            onUploadImage={onUploadImage}
            onImageRedacted={onImageRedacted}
            labels={{
              bold: te("boldSelection"),
              italic: te("italicSelection"),
              link: te("linkSelection"),
              bulletList: te("bulletList"),
              orderedList: te("numberedList"),
              blockquote: te("quote"),
              codeBlock: te("codeBlock"),
              align: featureEnabled(resolved, "alignment")
                ? { left: te("alignLeft"), center: te("alignCenter"), right: te("alignRight"), justify: te("alignJustify") }
                : undefined,
              highlight: featureEnabled(resolved, "highlight"),
            }}
            onLink={() => setShowLink(true)}
          />
        </>
      ) : null}
    </div>
  );
}
