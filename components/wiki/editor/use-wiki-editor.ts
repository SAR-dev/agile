"use client";

import { type Editor, type Extensions, useEditor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { attachmentIdFromDownloadUrl } from "@/lib/attachments/urls";
import type { LinkEmbedData } from "@/lib/editor/link-embed";
import { pruneEditorJson, stableStringify } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/tickets/description";
import { isAudioFile, uploadAndInsertAudio } from "./audio-node";
import { can, type EditorCapabilities, resolveCapabilities } from "./capabilities";
import { type DiagramStorage, DiagramStorageExtension } from "./diagram-node";
import { editorExtensions, noteExtensions } from "./extensions";
import { isVideoFile, uploadAndInsertVideos } from "./video-node";

export type UseWikiEditorOptions = {
  /** TipTap takes the stored document JSON directly — HTML round-trips lose marks. */
  content?: string | EditorJson;
  placeholder?: string;
  /** `false` renders the read-only view: no typing, links still clickable. */
  editable?: boolean;
  onChange?: (html: string) => void;
  onReady?: (editor: Editor) => void;
  /** Ctrl/Cmd+Enter. */
  onSave?: () => void;
  /**
   * When provided, pasted or dropped image and video files are uploaded through
   * this callback and inserted as inline images and video blocks. Return the
   * attachment's download URL, or null to skip the insertion.
   */
  onUploadImage?: (file: File) => Promise<string | null>;
  /**
   * When provided, pasting a bare URL with a collapsed selection fetches its
   * link-embed metadata through this callback and inserts an embed card
   * instead of the raw URL text. Return null to paste the URL as text.
   */
  onPasteUrl?: (url: string) => Promise<LinkEmbedData | null>;
  /** Extra extensions appended after the shared set (e.g. slash commands). */
  extraExtensions?: Extensions;
  /**
   * What this surface can do (see `capabilities.ts`). Omitted entries are
   * derived from the callbacks above so existing call sites keep their
   * behaviour; toolbars and menus should resolve the same object through
   * `resolveCapabilities` + `featureEnabled` instead of testing callbacks.
   */
  capabilities?: Partial<EditorCapabilities>;
  /**
   * While there are unsaved local changes, do not follow the stored document:
   * a re-render with an older draft would otherwise replace work the server
   * cannot know about yet (an in-progress diagram, for one).
   */
  pauseContentSync?: boolean;
};

/**
 * The shared TipTap setup for the ticket description editor and the wiki page
 * editor. Owns image paste/drop upload, Cmd/Ctrl+Enter and following the
 * stored document when it changes underneath the editor.
 */
export function useWikiEditor({
  content,
  placeholder,
  editable = true,
  onChange,
  onReady,
  onSave,
  onUploadImage,
  onPasteUrl,
  extraExtensions,
  capabilities,
  pauseContentSync,
}: UseWikiEditorOptions): Editor | null {
  const te = useTranslations("editor");
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;
  const uploadImageRef = React.useRef(onUploadImage);
  uploadImageRef.current = onUploadImage;
  const pasteUrlRef = React.useRef(onPasteUrl);
  pasteUrlRef.current = onPasteUrl;
  const onSaveRef = React.useRef(onSave);
  onSaveRef.current = onSave;
  const editorRef = React.useRef<Editor | null>(null);
  const extraExtensionsRef = React.useRef(extraExtensions);
  extraExtensionsRef.current = extraExtensions;
  const capabilitiesRef = React.useRef<EditorCapabilities>(resolveCapabilities());
  // A callback that exists is a capability the host has, unless it said otherwise.
  capabilitiesRef.current = resolveCapabilities({
    ...capabilities,
    upload: capabilities?.upload ?? Boolean(onUploadImage),
    fetchLinkEmbed: capabilities?.fetchLinkEmbed ?? Boolean(onPasteUrl),
  });

  const editor: Editor | null = useEditor(
    {
      editable,
      // The editor only ever renders in the browser (the shell hydrates first);
      // rendering it on the server makes TipTap warn about hydration mismatches.
      immediatelyRender: false,
      extensions: [
        ...(capabilitiesRef.current.preset === "notes" ? noteExtensions : editorExtensions)(placeholder ?? te("placeholder")),
        DiagramStorageExtension,
        ...(extraExtensionsRef.current ?? []),
      ],
      content: content ?? "",
      editorProps: {
        // Name the contenteditable itself: its wrapper's aria-label is not used
        // by screen readers for the editable region (axe aria-input-field-name).
        attributes: { "aria-label": te("contentAria") },
        handlePaste: (_view, event) => {
          if (takeMedia(event.clipboardData?.files, event)) return true;
          const fetchEmbed = pasteUrlRef.current;
          const current = editorRef.current;
          if (!fetchEmbed || !can(capabilitiesRef.current, "fetchLinkEmbed") || !current?.isEditable) return false;
          const { from, to } = current.state.selection;
          if (from !== to) return false;
          const text = event.clipboardData?.getData("text/plain")?.trim() ?? "";
          if (!/^https?:\/\/\S+$/i.test(text)) return false;
          event.preventDefault();
          const insertText = () => current.chain().focus().deleteRange({ from, to }).insertContent(text).run();
          void fetchEmbed(text)
            .then((embed) => {
              // A post-redirect URL can outgrow the validator's cap; fall back to plain text then.
              if (embed && embed.url.length <= 2048) {
                current.chain().focus().deleteRange({ from, to }).insertContent({ type: "linkEmbed", attrs: embed }).run();
              } else {
                // Documented fallback: paste the raw URL as text.
                insertText();
              }
            })
            .catch(() => insertText());
          return true;
        },
        handleDrop: (_view, event) => takeMedia(event.dataTransfer?.files, event),
        handleKeyDown: (_view, event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onSaveRef.current?.();
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor: updated }) => onChangeRef.current?.(updated.getHTML()),
    },
    [],
  );
  editorRef.current = editor;

  // Diagram saves reuse this surface's image upload (already parent-scoped by
  // the caller: wiki page or ticket), deriving the new attachment id from the
  // returned download URL. See diagram-node.tsx.
  React.useEffect(() => {
    if (!editor) return;
    const storage = (editor.storage as unknown as Record<string, unknown>).diagramStorage as DiagramStorage | undefined;
    if (!storage) return;
    storage.uploadDiagramFile = async (file) => {
      const url = await uploadImageRef.current?.(file);
      return attachmentIdFromDownloadUrl(url);
    };
  }, [editor]);

  // Read/edit toggle. Only call setEditable when the value actually changes:
  // TipTap emits an "update" event from setEditable even when unchanged, which
  // would fire onChange (and a phantom autosave) on every editor mount.
  const editableRef = React.useRef(editable);
  React.useEffect(() => {
    if (editor && editableRef.current !== editable) {
      editableRef.current = editable;
      editor.setEditable(editable);
    }
  }, [editor, editable]);

  // Follow the stored document when it changes underneath us (a save, or another
  // editor's change) — but never while the user has unsaved text of their own.
  // Compared in the stored (pruned) form: extensions with optional attributes would otherwise
  // make an unchanged document look different and trigger a needless setContent.
  const contentKey = typeof content === "string" ? content : stableStringify(pruneEditorJson(content ?? null));
  const contentRef = React.useRef(content);
  contentRef.current = content;
  const pauseSyncRef = React.useRef(pauseContentSync);
  pauseSyncRef.current = pauseContentSync;
  React.useEffect(() => {
    // A destroyed editor is still a non-null object (TipTap v3 destroys it in a
    // 1 ms timer after unmount); `getJSON()` survives but `commands` throws.
    if (!editor || editor.isDestroyed || pauseSyncRef.current) return;
    if (stableStringify(pruneEditorJson(editor.getJSON())) === contentKey) return;
    editor.commands.setContent(contentRef.current ?? "", { emitUpdate: false });
  }, [editor, contentKey]);

  const readyRef = React.useRef(onReady);
  readyRef.current = onReady;

  React.useEffect(() => {
    // Same use-after-destroy trap as the sync effect: on a back/forward restore the
    // effect can re-run while its `editor` is the destroyed wrapper.
    if (editor && !editor.isDestroyed) readyRef.current?.(editor);
  }, [editor]);

  /**
   * Paste and drop of image and video files route through the uploader so the bytes are
   * stored as an attachment, then inserted by its signed download URL (images inline,
   * videos as a player block).
   *
   * This lives in `editorProps`, not `editor.on("paste")`: `editorProps` is consulted
   * before any extension's handler, and returning `true` stops the rest — with a
   * listener on the event both the editor's own paste plugin and this handler ran, so
   * one screenshot produced two identical uploads. Every file on the clipboard is
   * taken, not just the first.
   */
  const takeMedia = (files: FileList | null | undefined, event: ClipboardEvent | DragEvent): boolean => {
    const media = Array.from(files ?? []).filter((file) => file.type.startsWith("image/") || isVideoFile(file) || isAudioFile(file));
    if (media.length === 0) return false;
    // Office apps put a picture of the selection beside its text. Notes take no files, so let the text paste.
    if (capabilitiesRef.current.preset === "notes" && "clipboardData" in event) {
      if (event.clipboardData?.getData("text/plain")) return false;
    }
    // Claim the event so the browser never also opens or inserts the file itself,
    // even on surfaces where uploads are disabled.
    event.preventDefault();
    if (!can(capabilitiesRef.current, "upload")) return true;
    void (async () => {
      for (const file of media) {
        if (isVideoFile(file)) {
          const current = editorRef.current;
          const upload = uploadImageRef.current;
          if (current && upload) await uploadAndInsertVideos(current, [file], upload, te("videoUploadFailed"));
          continue;
        }
        if (isAudioFile(file)) {
          const current = editorRef.current;
          const upload = uploadImageRef.current;
          if (current && upload) await uploadAndInsertAudio(current, [file], upload, te("audioUploadFailed"));
          continue;
        }
        try {
          const url = await uploadImageRef.current?.(file);
          if (url) editorRef.current?.chain().focus().setImage({ src: url }).run();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : te("imageUploadFailed"));
        }
      }
    })();
    return true;
  };

  return editor;
}
