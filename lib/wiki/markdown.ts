/**
 * Markdown export of a TipTap document (wiki page download).
 * Client-safe and dependency-free: every node the editor can produce gets a
 * Markdown form, derived nodes (TOC, child pages) are skipped, and anything
 * unknown keeps its text so nothing silently disappears.
 */

type JsonMark = { type?: string; attrs?: Record<string, unknown> };
type JsonNode = { type?: string; attrs?: Record<string, unknown>; text?: string; marks?: JsonMark[]; content?: JsonNode[] };

export type MarkdownOptions = {
  /** Resolved page links, keyed by target id (same shape the renderer uses). */
  pageLinks?: ReadonlyMap<string, { label: string; href?: string }>;
};

const asNode = (value: unknown): JsonNode | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as JsonNode) : null;

function inlineText(nodes: JsonNode[] | undefined, options: MarkdownOptions): string {
  return (nodes ?? []).map((node) => inline(node, options)).join("");
}

function inline(node: JsonNode, options: MarkdownOptions): string {
  if (node.type === "text") {
    let text = node.text ?? "";
    for (const mark of node.marks ?? []) {
      switch (mark.type) {
        case "bold":
          text = `**${text}**`;
          break;
        case "italic":
          text = `_${text}_`;
          break;
        case "strike":
          text = `~~${text}~~`;
          break;
        case "code":
          text = `\`${text}\``;
          break;
        case "link": {
          const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : "";
          if (href) text = `[${text}](${href})`;
          break;
        }
        default:
        // underline and highlight have no Markdown form: keep the text.
      }
    }
    return text;
  }
  switch (node.type) {
    case "hardBreak":
      return "  \n";
    case "mention": {
      const name = node.attrs?.name;
      return typeof name === "string" ? `@${name}` : "";
    }
    case "ticket": {
      const { projectKey, number } = node.attrs ?? {};
      return typeof projectKey === "string" && typeof number === "number" ? `${projectKey}-${number}` : "";
    }
    case "pageLink": {
      const pageId = typeof node.attrs?.pageId === "string" ? node.attrs.pageId : "";
      const target = options.pageLinks?.get(pageId);
      if (!target) return "";
      return target.href ? `[${target.label}](${target.href})` : target.label;
    }
    case "image": {
      const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "image";
      return src ? `![${alt}](${src})` : "";
    }
    default:
      return inlineText(node.content, options);
  }
}

function attachmentLink(node: JsonNode, kind: string): string {
  const id = typeof node.attrs?.attachmentId === "string" ? node.attrs.attachmentId : "";
  return id ? `[${kind} attachment](/api/attachments/${id}/download)` : "";
}

function listBlock(node: JsonNode, marker: (index: number, item: JsonNode) => string, options: MarkdownOptions): string {
  return (node.content ?? [])
    .map((item, index) => {
      const lines: string[] = [];
      for (const child of item.content ?? []) {
        const rendered = block(child, options);
        if (child.type === "bulletList" || child.type === "orderedList" || child.type === "taskList") {
          lines.push(
            rendered
              .split("\n")
              .map((line) => `  ${line}`)
              .join("\n"),
          );
        } else {
          lines.push(rendered);
        }
      }
      const [first = "", ...rest] = lines.join("\n").split("\n");
      return [`${marker(index, item)}${first}`, ...rest.map((line) => `  ${line}`)].join("\n");
    })
    .join("\n");
}

function tableBlock(node: JsonNode, options: MarkdownOptions): string {
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map((cell) =>
      inlineText(
        cell.content?.flatMap((child) => child.content ?? []),
        options,
      ),
    ),
  );
  if (rows.length === 0) return "";
  const width = Math.max(...rows.map((cells) => cells.length));
  const cellLine = (cells: string[]) => `| ${Array.from({ length: width }, (_, index) => cells[index] ?? "").join(" | ")} |`;
  const [header = [], ...body] = rows;
  return [cellLine(header), `| ${Array.from({ length: width }, () => "---").join(" | ")} |`, ...body.map(cellLine)].join("\n");
}

function block(value: unknown, options: MarkdownOptions): string {
  const node = asNode(value);
  if (!node) return "";
  switch (node.type) {
    case "doc":
      return (node.content ?? [])
        .map((child) => block(child, options))
        .filter(Boolean)
        .join("\n\n");
    case "paragraph":
      return inlineText(node.content, options);
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      return `${"#".repeat(level)} ${inlineText(node.content, options)}`;
    }
    case "blockquote":
      return (node.content ?? [])
        .map((child) => block(child, options))
        .join("\n\n")
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n");
    case "codeBlock": {
      const language = typeof node.attrs?.language === "string" && node.attrs.language !== "plaintext" ? node.attrs.language : "";
      const code = (node.content ?? []).map((child) => child.text ?? "").join("");
      return `\`\`\`${language}\n${code}\n\`\`\``;
    }
    case "horizontalRule":
      return "---";
    case "bulletList":
      return listBlock(node, () => "- ", options);
    case "orderedList":
      return listBlock(node, (index) => `${index + 1}. `, options);
    case "taskList":
      return listBlock(node, (_index, item) => (item.attrs?.checked ? "- [x] " : "- [ ] "), options);
    case "table":
      return tableBlock(node, options);
    case "panel": {
      const kind = typeof node.attrs?.kind === "string" ? node.attrs.kind : "note";
      const body = (node.content ?? []).map((child) => block(child, options)).join("\n\n");
      return `> **${kind}**\n>\n${body
        .split("\n")
        .map((line) => (line ? `> ${line}` : ">"))
        .join("\n")}`;
    }
    case "collapsible": {
      const title = typeof node.attrs?.title === "string" && node.attrs.title.trim() ? node.attrs.title.trim() : "Details";
      const body = (node.content ?? []).map((child) => block(child, options)).join("\n\n");
      return `### ${title}\n\n${body}`;
    }
    case "video":
      return attachmentLink(node, "video");
    case "audio":
      return attachmentLink(node, "audio");
    case "diagram":
      return attachmentLink(node, "diagram");
    case "sketch":
      return attachmentLink(node, "sketch");
    case "linkEmbed": {
      const url = typeof node.attrs?.url === "string" ? node.attrs.url : "";
      const title = typeof node.attrs?.title === "string" && node.attrs.title ? node.attrs.title : url;
      return url ? `[${title}](${url})` : "";
    }
    case "tocMacro":
    case "childPagesMacro":
      // Derived from the document/tree; nothing to export.
      return "";
    default: {
      const children = (node.content ?? []).map((child) => block(child, options)).filter(Boolean);
      return children.length > 0 ? children.join("\n\n") : inlineText([node], options);
    }
  }
}

/** Markdown for a stored TipTap document ("" when there is none). */
export function markdownFromJson(json: Record<string, unknown> | null | undefined, options: MarkdownOptions = {}): string {
  if (!json) return "";
  return block(json, options).trim();
}
