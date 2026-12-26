"use client";

import type { Editor } from "@tiptap/react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { updateTicketAction } from "@/app/actions/tickets";
import { useRedactedOriginals } from "@/components/wiki/editor/use-redacted-originals";
import type { EditorJson } from "@/components/wiki/editor-shell";
import { namedCopy, screenshotFileName, uploadTicketFile } from "@/lib/attachments/upload-client";
import { draftParagraphs } from "@/lib/editor/draft";
import { plainEditorJson, pruneEditorJson, stableStringify } from "@/lib/editor/plain-json";
import { onEditRequest } from "@/lib/shortcuts";
import { clearDescriptionDraft, readDescriptionDraft, saveDescriptionDraft } from "@/lib/tickets/description";
import type { TicketDetail } from "@/lib/tickets/types";
import { useTicketRefresh } from "./ticket-refresh";

/** A draft saved before versions existed has no known base; this never matches, so it always asks. */
const UNKNOWN_BASE = "1970-01-01T00:00:00.000Z";

/**
 * The description editing session: dirty/editing state, the version the edit
 * started from, localStorage draft restore/save, the stale-draft conflict
 * path, and the leave guards. The editor itself is rendered by
 * `TicketDescriptionSection`; this hook owns everything behind it.
 */
export function useTicketDescriptionDraft({
  ticket,
  descriptionContent,
  workspaceId,
  ticketKey,
}: {
  ticket: TicketDetail;
  descriptionContent: string | EditorJson;
  workspaceId: string;
  ticketKey: string;
}) {
  const t = useTranslations("tickets");
  const refresh = useTicketRefresh();
  const editorRef = useRef<Editor | null>(null);
  const redacted = useRedactedOriginals(`ticket:${ticket.id}`);
  const leavingRef = useRef(false);
  const draftTimerRef = useRef<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  // The ticket version this description edit started from. It is what a save is checked
  // against, so a restored draft is compared with the version it was written on.
  const baseUpdatedAtRef = useRef(ticket.updatedAt);
  // True when a restored draft was written on an older version of the ticket.
  const [draftStale, setDraftStale] = useState(false);
  const [saving, setSaving] = useState(false);
  // The beforeunload listener should not re-subscribe on every render just because
  // the translator identity changes; it reads the latest message from this ref.
  const leaveConfirmRef = useRef(t("leaveConfirm"));
  leaveConfirmRef.current = t("leaveConfirm");

  // While there are no unsaved changes the edit base follows the server version
  // (after a reload). It only ever moves forward: right after one's own save the base is
  // the version that save returned, and the sheet may still hold the older copy until its
  // reload lands. Once the text is dirty it stays put.
  useEffect(() => {
    if (!dirty && ticket.updatedAt > baseUpdatedAtRef.current) baseUpdatedAtRef.current = ticket.updatedAt;
  }, [dirty, ticket.updatedAt]);

  // Every way into editing (the pencil, a click on the text, the empty prompt, the global `E` shortcut)
  // opens the description and puts the caret in it, so the person can type straight away.
  const startEditing = useCallback(() => {
    setEditing(true);
    window.requestAnimationFrame(() => {
      // The frame can land after the editor unmounted; `commands` throws on a destroyed editor.
      const editor = editorRef.current;
      if (editor && !editor.isDestroyed) editor.commands.focus("end");
    });
  }, []);
  useEffect(() => onEditRequest(startEditing), [startEditing]);

  // Leaving with unsaved text must never be silent: the browser asks on tab close,
  // and in-app links ask before they navigate away from this ticket.
  useEffect(() => {
    if (!dirty) {
      leavingRef.current = false;
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (leavingRef.current) return;
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]");
      const href = anchor?.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      if (!window.confirm(leaveConfirmRef.current)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      leavingRef.current = true;
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const saveDescription = async () => {
    const editor = editorRef.current;
    if (!editor || saving) return;
    // TipTap nodes can carry non-plain values; the server validator expects a
    // JSON document, so normalise through JSON before crossing the action boundary.
    const descriptionJson = plainEditorJson(editor);
    setSaving(true);
    // `expectedUpdatedAt` turns a lost update into a conflict that keeps this text.
    const result = await updateTicketAction({
      workspaceId,
      key: ticketKey,
      description: editor.getText(),
      descriptionJson,
      expectedUpdatedAt: baseUpdatedAtRef.current,
    });
    setSaving(false);
    if (!result.ok) {
      // Deliberately do not clear `dirty`: the user's wording is still on screen.
      // Say what was wrong with the description instead of a bare "Invalid input".
      toast.error(result.error.fields?.descriptionJson ?? result.error.message);
      return;
    }
    // The save returns the new version: a second save before the reload finishes must
    // be checked against it, not against the copy the sheet still holds.
    baseUpdatedAtRef.current = result.data.updatedAt;
    setDirty(false);
    setDraftStale(false);
    clearDescriptionDraft(ticket.id);
    void redacted.flush(descriptionJson);
    setEditing(false);
    toast.success(t("descriptionSaved"));
    refresh();
  };

  const cancelDescription = () => {
    const editor = editorRef.current;
    if (editor) editor.commands.setContent(descriptionContent, { emitUpdate: false });
    clearDescriptionDraft(ticket.id);
    redacted.clear();
    baseUpdatedAtRef.current = ticket.updatedAt;
    setDraftStale(false);
    setDirty(false);
    setEditing(false);
  };

  const handleEditorReady = (editor: Editor) => {
    // Never store the destroyed wrapper: the onReady effect can deliver it on a
    // back/forward restore, and a dead ref would crash every later `commands` use.
    if (editor.isDestroyed) return;
    editorRef.current = editor;
    const draft = readDescriptionDraft(ticket.id);
    // Compared in the stored (pruned) form: raw editor JSON carries empty attrs for optional extensions.
    if (draft && stableStringify(pruneEditorJson(draft.doc)) !== stableStringify(pruneEditorJson(descriptionContent))) {
      editor.commands.setContent(draft.doc, { emitUpdate: false });
      setEditing(true);
      setDirty(true);
      if (draft.baseUpdatedAt === ticket.updatedAt) {
        baseUpdatedAtRef.current = ticket.updatedAt;
        toast.info(t("draftRestored"));
      } else {
        // Keep the draft against the version it was written on, so saving it
        // hits the conflict check instead of silently replacing a newer edit.
        baseUpdatedAtRef.current = draft.baseUpdatedAt ?? UNKNOWN_BASE;
        setDraftStale(true);
        toast.warning(t("draftStaleToast"));
      }
    }
  };

  const handleEditorChange = () => {
    setDirty(true);
    const editor = editorRef.current;
    if (!editor) return;
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    const base = baseUpdatedAtRef.current;
    draftTimerRef.current = window.setTimeout(
      () => saveDescriptionDraft(ticket.id, pruneEditorJson(editor.getJSON()) as Record<string, unknown>, base),
      400,
    );
  };

  const uploadDescriptionImage = (file: File) =>
    uploadTicketFile(ticket.id, namedCopy(file, screenshotFileName(new Date())))
      .then((view) => view.downloadUrl)
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : t("imageUploadFailed"));
        return null;
      });

  const overwriteDraft = () => {
    // A deliberate choice: the draft now replaces the current version on Save.
    baseUpdatedAtRef.current = ticket.updatedAt;
    setDraftStale(false);
  };

  const insertAiDraft = (text: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.chain().focus().insertContent(draftParagraphs(text)).run();
  };

  const replaceAiDraft = (text: string) => {
    const editor = editorRef.current;
    // The dialog awaits the AI request; the section can unmount before the result lands.
    if (!editor || editor.isDestroyed) return;
    editor.commands.setContent({ type: "doc", content: draftParagraphs(text) });
  };

  return {
    editing,
    dirty,
    saving,
    draftStale,
    startEditing,
    cancelDescription,
    saveDescription,
    overwriteDraft,
    handleEditorReady,
    handleEditorChange,
    uploadDescriptionImage,
    redactDescriptionImage: redacted.add,
    insertAiDraft,
    replaceAiDraft,
  };
}
