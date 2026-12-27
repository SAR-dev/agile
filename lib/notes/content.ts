import type { EditorJson } from "@/lib/editor/validate-content";

/**
 * Node types that belong to shared wiki content but are forbidden in private notes.
 * The server rejects them and the editor leaves them out of its schema, so a paste
 * drops them instead of producing a note that cannot be saved.
 */
export const NOTE_DENIED_NODES: readonly string[] = [
  "image",
  "video",
  "audio",
  "diagram",
  "sketch",
  "linkEmbed",
  "ticket",
  "pageLink",
  "mention",
  "tocMacro",
  "childPagesMacro",
];

const INLINE_NODES = new Set(["text", "hardBreak"]);

/** Text runs of one block join as written; separate blocks and line breaks become a space. */
export function plainTextFromNoteJson(value: unknown): string {
  const walk = (node: EditorJson): string => {
    if (typeof node.text === "string") return node.text;
    if (node.type === "hardBreak") return " ";
    if (!Array.isArray(node.content)) return "";
    return node.content
      .map((child) => (child && typeof child === "object" ? (INLINE_NODES.has(child.type ?? "") ? walk(child) : ` ${walk(child)} `) : ""))
      .join("");
  };
  if (!value || typeof value !== "object") return "";
  return walk(value as EditorJson)
    .replace(/\s+/g, " ")
    .trim();
}
