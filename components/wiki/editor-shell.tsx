"use client";

import { type Editor, EditorContent, useEditorState } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Spinner } from "@/components/ui/spinner";
import { EditorBubbleMenu } from "@/components/wiki/editor/bubble-menu";
import { type EditorCapabilities, resolveCapabilities } from "@/components/wiki/editor/capabilities";
import { createMentionSuggestion, type SearchMembers } from "@/components/wiki/editor/mention-suggest";
import { EditorToolbar } from "@/components/wiki/editor/toolbar";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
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
  /** Shows an AI draft button in the toolbar and hands the editor text to the caller. */
  ai?: { enabled: boolean; label?: string; onGenerate: (currentText: string) => void };
  className?: string;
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
  ai,
  className,
  capabilities,
}: EditorShellProps) {
  const t = useTranslations("ai");
  const te = useTranslations("editor");
  const resolved = resolveCapabilities({
    ...capabilities,
    upload: capabilities?.upload ?? Boolean(onUploadImage),
    searchMembers: capabilities?.searchMembers ?? Boolean(onSearchMembers),
    ai: capabilities?.ai ?? Boolean(ai?.enabled),
  });
  const searchMembersRef = React.useRef(onSearchMembers);
  searchMembersRef.current = onSearchMembers;
  const mentionExtension = React.useMemo(
    () => createMentionSuggestion((query) => searchMembersRef.current?.(query) ?? Promise.resolve([])),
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
    extraExtensions: onSearchMembers ? [mentionExtension] : [],
    capabilities: resolved,
  });
  // Re-render on every transaction so toolbar `isActive` states stay current.
  useEditorState({ editor, selector: ({ transactionNumber }) => transactionNumber });
  const [showLink, setShowLink] = React.useState(false);

  if (!editor) {
    return (
      <div
        data-slot="editor-shell"
        className={cn("flex items-center gap-2 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground", className)}
      >
        <Spinner /> {te("loading")}
      </div>
    );
  }

  return (
    <div data-slot="editor-shell" className={cn("flex flex-col rounded-lg border border-border bg-card", className)}>
      {editable ? (
        <EditorToolbar
          editor={editor}
          capabilities={resolved}
          onUploadImage={onUploadImage}
          onAiAssist={ai?.enabled ? ai.onGenerate : undefined}
          aiLabel={ai?.label ?? t("draft.button")}
          linkOpen={showLink}
          onLinkOpenChange={setShowLink}
        />
      ) : null}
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
        className="wiki-prose px-4 py-3"
      />
      <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{te("footerHint")}</div>
      <EditorBubbleMenu
        editor={editor}
        labels={{ bold: te("boldSelection"), italic: te("italicSelection"), link: te("linkSelection") }}
        onLink={() => setShowLink(true)}
      />
    </div>
  );
}
