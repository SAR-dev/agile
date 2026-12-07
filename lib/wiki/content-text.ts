/**
 * Plain-text rendering of a TipTap document JSON, one line per block.
 * Client-safe (no server imports) — used to feed the version diff viewer.
 */

type JsonNode = { type?: string; text?: string; content?: JsonNode[] };

function inlineText(node: JsonNode): string {
  if (typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  return (node.content ?? []).map(inlineText).join("");
}

function renderBlock(node: JsonNode, lines: string[]): void {
  switch (node.type) {
    case "doc":
      for (const child of node.content ?? []) renderBlock(child, lines);
      return;
    case "bulletList":
    case "orderedList":
    case "taskList":
      for (const child of node.content ?? []) renderBlock(child, lines);
      return;
    case "listItem":
    case "taskItem":
      lines.push(`- ${inlineText(node)}`);
      return;
    case "table":
      for (const row of node.content ?? []) {
        lines.push((row.content ?? []).map((cell) => inlineText(cell)).join(" | "));
      }
      return;
    case "horizontalRule":
      lines.push("---");
      return;
    default:
      // paragraph, heading, blockquote, codeBlock, and anything unknown
      lines.push(inlineText(node));
  }
}

export function jsonToPlainText(json: Record<string, unknown> | null | undefined): string {
  if (!json) return "";
  const lines: string[] = [];
  renderBlock(json as JsonNode, lines);
  return lines.join("\n").trim();
}
