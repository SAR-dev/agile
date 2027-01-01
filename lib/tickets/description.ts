import { z } from "zod";
import { checkContentJson, type EditorJson, isPlainObject } from "@/lib/editor/validate-content";

/**
 * Ticket descriptions are TipTap documents written by the browser and are untrusted
 * (golden rule 5), so every save is checked for structure before it is stored.
 * The checks live in `lib/editor/validate-content.ts`, shared with wiki content;
 * this module keeps the description-specific helpers (HTML fallback, local drafts).
 */

export type { EditorJson };

/** Returns a human-readable problem, or null when the document is acceptable. */
export function checkDescriptionJson(value: unknown): string | null {
  return checkContentJson(value, { label: "Description" });
}

export const descriptionJsonSchema = z.record(z.string(), z.unknown()).superRefine((value, ctx) => {
  const problem = checkDescriptionJson(value);
  if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["descriptionJson"] });
});

/**
 * Fallback for descriptions saved before JSON was stored: plain text becomes
 * paragraphs. Never used when `descriptionJson` is present, so rich text is
 * never flattened on the way into the editor.
 */
export function plainTextToHtml(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/**
 * What the editor is seeded with: the stored document JSON when we have it, and
 * plain-text paragraphs only for descriptions saved before JSON existed. Returning the
 * JSON unchanged (instead of rendering it to HTML) is what keeps bold, links, task
 * lists and tables from being flattened — and then overwritten — on the next save.
 */
export function descriptionContent(ticket: {
  descriptionJson?: Record<string, unknown> | null;
  description?: string | null;
}): string | EditorJson {
  if (ticket.descriptionJson) return ticket.descriptionJson;
  return plainTextToHtml(ticket.description);
}

/**
 * True when a document holds nothing a person would want to keep: no text, image or
 * rule. An editor that was typed into and cleared still produces `{type:"doc",
 * content:[{type:"paragraph"}]}`, which must not count as a draft.
 */
export function isEmptyDescription(doc: unknown): boolean {
  if (!isPlainObject(doc)) return true;
  if (
    doc.type === "image" ||
    doc.type === "horizontalRule" ||
    doc.type === "diagram" ||
    doc.type === "sketch" ||
    doc.type === "video" ||
    doc.type === "audio" ||
    doc.type === "mention" ||
    doc.type === "ticket" ||
    doc.type === "linkEmbed"
  )
    return false;
  if (doc.type === "collapsible" && isPlainObject(doc.attrs) && typeof doc.attrs.title === "string" && doc.attrs.title.trim() !== "") {
    return false;
  }
  if (typeof doc.text === "string" && doc.text.trim() !== "") return false;
  if (Array.isArray(doc.content)) return doc.content.every((child) => isEmptyDescription(child));
  return true;
}

/** Adds plain text after whatever a document already holds, so an image-only description is not replaced. */
export function appendParagraphs(doc: Record<string, unknown> | null, text: string): Record<string, unknown> {
  const existing = doc && Array.isArray(doc.content) && !isEmptyDescription(doc) ? doc.content : [];
  const added = text
    .split("\n")
    .map((line) => (line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" }));
  return { type: "doc", content: [...existing, ...added] };
}

const draftKey = (ticketId: string) => `agile:ticket-desc:${ticketId}`;

/**
 * A draft remembers the version of the ticket it was started from. Without it, a
 * restored draft would be saved against the *current* version, so the conflict check
 * would pass even if somebody else changed the description in the meantime.
 */
export type DescriptionDraft = {
  /** `updatedAt` of the ticket when editing started; null for drafts saved before versions existed. */
  baseUpdatedAt: string | null;
  doc: Record<string, unknown>;
};

/**
 * Keep an unsaved description on the machine. A navigation, a crash or a closed tab
 * must not silently discard what somebody wrote (P0-5).
 */
export function saveDescriptionDraft(ticketId: string, doc: Record<string, unknown>, baseUpdatedAt: string): void {
  try {
    const draft: DescriptionDraft = { baseUpdatedAt, doc };
    window.localStorage.setItem(draftKey(ticketId), JSON.stringify(draft));
  } catch {
    // Storage can be full or blocked; the warnings still apply.
  }
}

export function readDescriptionDraft(ticketId: string): DescriptionDraft | null {
  try {
    const raw = window.localStorage.getItem(draftKey(ticketId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return null;
    if (isPlainObject(parsed.doc)) {
      const base = typeof parsed.baseUpdatedAt === "string" ? parsed.baseUpdatedAt : null;
      return { baseUpdatedAt: base, doc: parsed.doc };
    }
    // Older drafts were the bare document, with no version to compare against.
    if (parsed.type === "doc") return { baseUpdatedAt: null, doc: parsed };
    return null;
  } catch {
    return null;
  }
}

export function clearDescriptionDraft(ticketId: string): void {
  try {
    window.localStorage.removeItem(draftKey(ticketId));
  } catch {
    // Nothing to clear.
  }
}
