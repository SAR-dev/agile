import { pruneEditorJson, stableStringify } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/editor/validate-content";

/** Unsaved text kept in this browser, with the saved version it was typed over. */
export type NoteDraft = { title: string; bodyJson: EditorJson; baseUpdatedAt: string | null };

type Content = { title: string; bodyJson: EditorJson };

const key = (noteId: string) => `notes:draft:${noteId}`;

export function sameNoteContent(a: Content, b: Content): boolean {
  return a.title === b.title && stableStringify(pruneEditorJson(a.bodyJson)) === stableStringify(pruneEditorJson(b.bodyJson));
}

export function readDraft(noteId: string): NoteDraft | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key(noteId)) ?? "null") as Partial<NoteDraft> | null;
    if (!parsed || typeof parsed.title !== "string" || parsed.bodyJson?.type !== "doc") return null;
    return { title: parsed.title, bodyJson: parsed.bodyJson, baseUpdatedAt: parsed.baseUpdatedAt ?? null };
  } catch {
    return null;
  }
}

/** False when the browser refused (storage blocked or full). */
export function writeDraft(noteId: string, draft: NoteDraft): boolean {
  try {
    window.localStorage.setItem(key(noteId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(noteId: string): void {
  try {
    window.localStorage.removeItem(key(noteId));
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
