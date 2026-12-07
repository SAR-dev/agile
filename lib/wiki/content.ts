/**
 * Plain-text extraction from TipTap (ProseMirror) document JSON.
 * Used for the page search index (`content_text`) and previews.
 */

type JsonNode = { type?: string; text?: string; content?: JsonNode[] };

const BLOCKS_WITH_BLOCKS = new Set(["doc", "listItem", "table", "tableRow", "tableCell", "tableHeader"]);

function asNode(value: unknown): JsonNode | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonNode) : null;
}

function blockText(node: JsonNode | null, out: string[]): void {
  const n = asNode(node);
  if (!n) return;
  const children = Array.isArray(n.content) ? n.content : [];
  if (BLOCKS_WITH_BLOCKS.has(n.type ?? "")) {
    for (const child of children) blockText(child, out);
    return;
  }
  const text = inlineText(children);
  if (text) out.push(text);
}

function inlineText(children: JsonNode[]): string {
  let text = "";
  for (const child of children) {
    const n = asNode(child);
    if (!n) continue;
    if (typeof n.text === "string") {
      text += n.text;
      continue;
    }
    text += Array.isArray(n.content) ? inlineText(n.content) : n.type === "hardBreak" ? "\n" : "";
  }
  return text;
}

export function textFromJson(json: unknown): string {
  const doc = asNode(json);
  const out: string[] = [];
  for (const child of doc?.content ?? []) blockText(child, out);
  return out.join("\n");
}
