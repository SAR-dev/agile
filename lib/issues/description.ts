import { z } from "zod";

/**
 * Issue descriptions are TipTap documents written by the browser and are untrusted
 * (golden rule 5), so every save is checked for structure before it is stored:
 * allowed node and mark types only, bounded depth, node count and size, safe heading
 * levels, safe link protocols and attachment-only image sources.
 *
 * The check is deliberately independent of TipTap: it validates the shape the editor
 * produces, not the editor itself.
 */

/**
 * ProseMirror document JSON. TipTap's own `JSONContent` type lives in `@tiptap/core`,
 * which is not a direct dependency, so the shape is declared structurally here.
 */
export type EditorJson = {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: EditorJson[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
};

const MAX_DEPTH = 20;
const MAX_NODES = 4000;
const MAX_TEXT = 20000;
const MAX_JSON_CHARS = 400_000;
const MAX_ATTR_STRING = 2000;

/** Every node type the issue editor can produce (StarterKit + task list + tables + image). */
const NODE_TYPES = new Set([
  "doc",
  "paragraph",
  "text",
  "hardBreak",
  "heading",
  "horizontalRule",
  "blockquote",
  "codeBlock",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "image",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
]);

const MARK_TYPES = new Set(["bold", "italic", "code", "strike", "underline", "link"]);

/** Inline images only ever point at this workspace's attachment downloads. */
const ATTACHMENT_SRC = /^\/api\/attachments\/[0-9a-fA-F-]{36}\/download$/;

/** Links may be absolute http(s), a mailto/tel, or a same-site path or anchor. */
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkAttrs(type: string, attrs: Record<string, unknown>): string | null {
  if (type === "heading") {
    const level = attrs.level;
    if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > 6) {
      return "Description contains an invalid heading level";
    }
  }
  if (type === "image") {
    const src = attrs.src;
    if (typeof src !== "string" || !ATTACHMENT_SRC.test(src)) return "Description contains an image that is not an attachment";
    for (const key of ["alt", "title"] as const) {
      const value = attrs[key];
      if (value !== undefined && value !== null && (typeof value !== "string" || value.length > MAX_ATTR_STRING)) {
        return "Description contains an invalid image label";
      }
    }
    return null;
  }
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null) continue;
    if (typeof value === "number" || typeof value === "boolean") continue;
    if (typeof value === "string") {
      if (value.length > MAX_ATTR_STRING) return `Description attribute "${key}" is too long`;
      if (key === "href" && !SAFE_HREF.test(value)) return "Description contains an unsafe link";
      continue;
    }
    return `Description attribute "${key}" has an unsupported value`;
  }
  return null;
}

function checkMarks(marks: unknown): string | null {
  if (!Array.isArray(marks)) return "Description contains invalid formatting";
  for (const mark of marks) {
    if (!isPlainObject(mark)) return "Description contains invalid formatting";
    if (typeof mark.type !== "string" || !MARK_TYPES.has(mark.type)) {
      return `Description contains unsupported formatting (${String(mark.type)})`;
    }
    if (mark.attrs !== undefined) {
      if (!isPlainObject(mark.attrs)) return "Description contains invalid formatting";
      const problem = checkAttrs("mark", mark.attrs);
      if (problem) return problem;
    }
  }
  return null;
}

function checkNode(value: unknown, depth: number, counter: { nodes: number }): string | null {
  if (depth > MAX_DEPTH) return "Description is nested too deeply";
  counter.nodes += 1;
  if (counter.nodes > MAX_NODES) return "Description has too many parts";
  if (!isPlainObject(value)) return "Description contains an invalid part";

  const type = value.type;
  if (typeof type !== "string" || !NODE_TYPES.has(type)) return `Description contains an unsupported block (${String(type)})`;
  if (value.attrs !== undefined) {
    if (!isPlainObject(value.attrs)) return "Description contains invalid attributes";
    const problem = checkAttrs(type, value.attrs);
    if (problem) return problem;
  }
  if (value.marks !== undefined) {
    const problem = checkMarks(value.marks);
    if (problem) return problem;
  }
  if (value.text !== undefined) {
    if (typeof value.text !== "string") return "Description contains invalid text";
    if (value.text.length > MAX_TEXT) return "Description text is too long";
  }
  if (value.content !== undefined) {
    if (!Array.isArray(value.content)) return "Description contains invalid blocks";
    for (const child of value.content) {
      const problem = checkNode(child, depth + 1, counter);
      if (problem) return problem;
    }
  }
  return null;
}

/** Returns a human-readable problem, or null when the document is acceptable. */
export function checkDescriptionJson(value: unknown): string | null {
  if (!isPlainObject(value)) return "Description must be a document";
  if (value.type !== "doc") return "Description must be a document";
  if (JSON.stringify(value).length > MAX_JSON_CHARS) return "Description is too large";
  return checkNode(value, 0, { nodes: 0 });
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
export function descriptionContent(issue: {
  descriptionJson?: Record<string, unknown> | null;
  description?: string | null;
}): string | EditorJson {
  if (issue.descriptionJson) return issue.descriptionJson;
  return plainTextToHtml(issue.description);
}

/**
 * True when a document holds nothing a person would want to keep: no text, image or
 * rule. An editor that was typed into and cleared still produces `{type:"doc",
 * content:[{type:"paragraph"}]}`, which must not count as a draft.
 */
export function isEmptyDescription(doc: unknown): boolean {
  if (!isPlainObject(doc)) return true;
  if (doc.type === "image" || doc.type === "horizontalRule") return false;
  if (typeof doc.text === "string" && doc.text.trim() !== "") return false;
  if (Array.isArray(doc.content)) return doc.content.every((child) => isEmptyDescription(child));
  return true;
}

const draftKey = (issueId: string) => `agile:issue-desc:${issueId}`;

/**
 * A draft remembers the version of the issue it was started from. Without it, a
 * restored draft would be saved against the *current* version, so the conflict check
 * would pass even if somebody else changed the description in the meantime.
 */
export type DescriptionDraft = {
  /** `updatedAt` of the issue when editing started; null for drafts saved before versions existed. */
  baseUpdatedAt: string | null;
  doc: Record<string, unknown>;
};

/**
 * Keep an unsaved description on the machine. A navigation, a crash or a closed tab
 * must not silently discard what somebody wrote (P0-5).
 */
export function saveDescriptionDraft(issueId: string, doc: Record<string, unknown>, baseUpdatedAt: string): void {
  try {
    const draft: DescriptionDraft = { baseUpdatedAt, doc };
    window.localStorage.setItem(draftKey(issueId), JSON.stringify(draft));
  } catch {
    // Storage can be full or blocked; the warnings still apply.
  }
}

export function readDescriptionDraft(issueId: string): DescriptionDraft | null {
  try {
    const raw = window.localStorage.getItem(draftKey(issueId));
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

export function clearDescriptionDraft(issueId: string): void {
  try {
    window.localStorage.removeItem(draftKey(issueId));
  } catch {
    // Nothing to clear.
  }
}
