import { checkContentJson, type EditorJson, isPlainObject } from "@/lib/editor/validate-content";

/**
 * The comment formatting subset: everything beyond this list is rejected on
 * write (headings, tables, task lists, panels, link embeds).
 * The shared validator still runs first for size/depth/link-safety and the
 * attachment-only image rule (it also validates the ticket chip's attributes),
 * then this walk enforces the narrower set.
 */
export const COMMENT_NODE_TYPES = new Set([
  "doc",
  "paragraph",
  "text",
  "hardBreak",
  "blockquote",
  "codeBlock",
  "bulletList",
  "orderedList",
  "listItem",
  "image",
  "ticket",
]);

export const COMMENT_MARK_TYPES = new Set(["bold", "italic", "strike", "code", "link"]);

/** Attachment ids referenced by inline image nodes in a comment document. */
export function inlineImageAttachmentIds(doc: unknown): Set<string> {
  const ids = new Set<string>();
  const walk = (node: unknown): void => {
    if (!isPlainObject(node)) return;
    if (node.type === "image" && isPlainObject(node.attrs) && typeof node.attrs.src === "string") {
      const match = /\/api\/attachments\/([0-9a-fA-F-]{36})\/download/.exec(node.attrs.src);
      if (match?.[1]) ids.add(match[1]);
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(doc);
  return ids;
}

/** Walks a document and rejects any node or mark outside the given formatting subset. */
export function checkSubset(node: unknown, label = "Comment", nodeTypes: ReadonlySet<string> = COMMENT_NODE_TYPES): string | null {
  if (!isPlainObject(node)) return `${label} contains an invalid part`;
  const type = typeof node.type === "string" ? node.type : "";
  if (!nodeTypes.has(type)) return `${label} contains unsupported formatting (${type})`;
  if (Array.isArray(node.marks)) {
    for (const mark of node.marks) {
      if (isPlainObject(mark) && typeof mark.type === "string" && !COMMENT_MARK_TYPES.has(mark.type)) {
        return `${label} contains unsupported formatting (${mark.type})`;
      }
    }
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      const problem = checkSubset(child, label, nodeTypes);
      if (problem) return problem;
    }
  }
  return null;
}

/** Returns a human-readable problem, or null when acceptable. Empty docs pass here; emptiness is checked by callers. */
export function checkCommentJson(value: unknown): string | null {
  return checkContentJson(value, { label: "Comment" }) ?? checkSubset(value);
}

/** `PROJ-12` for a well-formed ticket chip node (key upper-cased, as the chip node does on parse), otherwise an empty string. */
export function ticketChipKey(node: Record<string, unknown>): string {
  const attrs = isPlainObject(node.attrs) ? node.attrs : {};
  const { projectKey, number } = attrs;
  if (typeof projectKey !== "string" || !/^[A-Za-z][A-Za-z0-9]{0,9}$/.test(projectKey)) return "";
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1) return "";
  return `${projectKey.toUpperCase()}-${number}`;
}

/** Whether a document has any visible content (text, an inline image or an ticket chip). */
export function hasCommentContent(doc: unknown): boolean {
  if (!isPlainObject(doc) || !Array.isArray(doc.content)) return false;
  const walk = (node: unknown): boolean => {
    if (!isPlainObject(node)) return false;
    if (node.type === "image" || node.type === "ticket") return true;
    if (typeof node.text === "string" && node.text.trim() !== "") return true;
    return Array.isArray(node.content) && node.content.some(walk);
  };
  return doc.content.some(walk);
}

/**
 * Derives the plain-text twin of a comment document. Server-side this is the
 * trusted text for mention parsing, excerpts and search — the client's own
 * copy is never stored. Unknown node types still contribute their text.
 */
export function plainTextFromCommentJson(doc: unknown): string {
  const blocks: string[] = [];
  const inlineText = (node: unknown): string => {
    if (!isPlainObject(node)) return "";
    if (node.type === "text" && typeof node.text === "string") return node.text;
    if (node.type === "hardBreak") return "\n";
    if (node.type === "image") return "";
    // An ticket chip is an atom with no text child; keep its key so the stored
    // text (search, notifications, emails) still says which ticket was linked.
    if (node.type === "ticket") return ticketChipKey(node);
    return Array.isArray(node.content) ? node.content.map(inlineText).join("") : "";
  };
  const walkBlock = (node: unknown): void => {
    if (!isPlainObject(node)) return;
    switch (node.type) {
      case "bulletList":
      case "orderedList": {
        if (Array.isArray(node.content)) for (const item of node.content) walkBlock(item);
        return;
      }
      case "listItem": {
        if (Array.isArray(node.content)) node.content.forEach(walkBlock);
        // Nested lists under an item already emitted their own lines.
        return;
      }
      case "blockquote": {
        if (Array.isArray(node.content)) node.content.forEach(walkBlock);
        return;
      }
      default: {
        const text = inlineText(node).trim();
        if (text) blocks.push(text);
      }
    }
  };
  if (isPlainObject(doc) && Array.isArray(doc.content)) doc.content.forEach(walkBlock);
  return blocks.join("\n\n").trim();
}

/** Wraps legacy plain text as a minimal document (edit fallback for pre-rich comments). */
export function commentDocFromText(text: string): EditorJson {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => ({
      type: "paragraph",
      content: chunk
        .split("\n")
        .flatMap((line, index) => (index === 0 ? [{ type: "text", text: line }] : [{ type: "hardBreak" }, { type: "text", text: line }])),
    }));
  return { type: "doc", content: paragraphs.length > 0 ? paragraphs : [{ type: "paragraph" }] };
}
