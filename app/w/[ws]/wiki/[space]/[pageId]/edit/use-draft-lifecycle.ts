"use client";

import type { Editor } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { discardDraftAction, publishAction, saveDraftAction } from "@/app/actions/wiki-pages";
import type { DraftSaveState } from "@/components/wiki/draft-saved-indicator";
import { useRedactedOriginals } from "@/components/wiki/editor/use-redacted-originals";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/tickets/description";

type UsePageDraftOptions = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  /** The server-rendered title, restored after a discard. */
  savedTitle: string;
  publishedContentJson: Record<string, unknown> | null;
  baseVersionId: string | null;
  editorRef: React.RefObject<Editor | null>;
  /** Called after a successful discard so the caller can close its dialog. */
  onDiscarded: () => void;
  /** Called after a successful publish so the caller can close its dialog. */
  onPublished: () => void;
};

/**
 * Owns the edit-page draft lifecycle: title, debounced saving, publishing,
 * discarding, and the unsaved-changes warning.
 */
export function usePageDraft({
  workspaceSlug,
  workspaceId,
  spaceKey,
  pageId,
  savedTitle,
  publishedContentJson,
  baseVersionId,
  editorRef,
  onDiscarded,
  onPublished,
}: UsePageDraftOptions) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const tc = useTranslations("common");
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const [title, setTitle] = React.useState(savedTitle);
  const [saveState, setSaveState] = React.useState<DraftSaveState>("saved");
  const [conflict, setConflict] = React.useState(false);
  const [discarding, setDiscarding] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);
  const [versionMessage, setVersionMessage] = React.useState("");
  const redacted = useRedactedOriginals(`page:${pageId}`);
  const titleAreaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const timer = React.useRef<number | undefined>(undefined);

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  // Auto-grow the borderless title field as its (wrapped) text grows.
  const growTitle = React.useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  React.useEffect(() => {
    growTitle(titleAreaRef.current);
  }, [growTitle]);

  // markChanged captures saveNow when the user types; a state-closed title
  // would save the previous value. Read the current title through a ref.
  const titleRef = React.useRef(title);
  React.useEffect(() => {
    titleRef.current = title;
  }, [title]);

  // Sequenced saves: a completion from an older save must never overwrite
  // the state of a newer one, and edits made during a flight re-save.
  const saveSeqRef = React.useRef(0);
  const dirtyRef = React.useRef(false);

  const saveNow = React.useCallback(async () => {
    const current = editorRef.current;
    if (!current) return;
    const seq = ++saveSeqRef.current;
    dirtyRef.current = false;
    setSaveState("saving");
    const result = await saveDraftAction({
      workspaceId,
      spaceKey,
      pageId,
      title: titleRef.current.trim() || tc("untitledPage"),
      contentJson: plainEditorJson(current),
      baseVersionId,
    });
    if (seq !== saveSeqRef.current) return;
    if (!result.ok) {
      setSaveState("unsaved");
      toast.error(result.error?.message ?? t("draftSaveFailed"));
      return;
    }
    if (dirtyRef.current) {
      void saveNowRef.current?.();
      return;
    }
    setSaveState("saved");
  }, [workspaceId, spaceKey, pageId, baseVersionId, t, tc, editorRef]);
  const saveNowRef = React.useRef(saveNow);
  saveNowRef.current = saveNow;

  const markChanged = React.useCallback(() => {
    dirtyRef.current = true;
    window.clearTimeout(timer.current);
    setSaveState("unsaved");
    timer.current = window.setTimeout(() => void saveNow(), 1500);
  }, [saveNow]);

  // Warn on tab close / navigation while a draft is unsaved or saving.
  React.useEffect(() => {
    if (saveState === "saved") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const publish = React.useCallback(
    async (overwrite: boolean) => {
      const current = editorRef.current;
      if (!current || publishing) return;
      setPublishing(true);
      const contentJson = plainEditorJson(current);
      const result = await publishAction({
        workspaceId,
        spaceKey,
        pageId,
        title: title.trim() || tc("untitledPage"),
        contentJson,
        message: versionMessage.trim() || null,
        baseVersionId,
        force: overwrite,
      });
      if (!result.ok) {
        // Keep the dialog and the typed version message so the user can retry.
        setPublishing(false);
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      window.clearTimeout(timer.current);
      setSaveState("saved");
      if (result.data.conflict && !overwrite) {
        setPublishing(false);
        // Keep the message: an overwrite retry from the banner reuses it.
        // Re-render so the banner can show who saved the newer version.
        setConflict(true);
        router.refresh();
        return;
      }
      setVersionMessage("");
      setConflict(false);
      void redacted.flush(contentJson);
      toast.success(t("publishedVersion", { version: result.data.versionNumber }));
      // Next keeps this page mounted (hidden) after leaving it, so "Edit" brings the
      // same state back: the dialog and the pending flag have to be cleared here.
      setPublishing(false);
      onPublished();
      router.push(`${base}/${pageId}`);
    },
    [
      base,
      workspaceId,
      spaceKey,
      pageId,
      title,
      versionMessage,
      baseVersionId,
      router,
      t,
      tc,
      terr,
      publishing,
      editorRef,
      onPublished,
      redacted,
    ],
  );

  const discardDraft = async () => {
    if (discarding) return;
    setDiscarding(true);
    try {
      const result = await discardDraftAction({ workspaceId, spaceKey, pageId });
      if (!result.ok) {
        // Dialog stays open and the draft stays put so the user can retry.
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      onDiscarded();
      redacted.clear();
      window.clearTimeout(timer.current);
      dirtyRef.current = false;
      saveSeqRef.current += 1;
      // The discard awaits a server action; the editor may have been destroyed by
      // the time it resolves, and `commands` throws on a destroyed editor.
      if (editorRef.current && !editorRef.current.isDestroyed) {
        editorRef.current.commands.setContent((publishedContentJson ?? "") as EditorJson);
      }
      setTitle(savedTitle);
      requestAnimationFrame(() => growTitle(titleAreaRef.current));
      setSaveState("saved");
      toast.success(t("draftDiscarded"));
      router.refresh();
    } finally {
      setDiscarding(false);
    }
  };

  return {
    title,
    setTitle,
    titleAreaRef,
    growTitle,
    saveState,
    conflict,
    setConflict,
    publishing,
    discarding,
    versionMessage,
    setVersionMessage,
    markChanged,
    publish,
    discardDraft,
    redactImage: redacted.add,
    /** The wikiPage translator, for the page's own labels. */
    t,
  };
}
