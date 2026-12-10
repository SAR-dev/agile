/**
 * Atlassian Document Format (ADF) → HTML.
 *
 * ADF is Jira Cloud's rich text (and Confluence Cloud's `atlas_doc_format`).
 * The HTML produced here is fed into `htmlToTiptap`, so it only needs to use
 * constructs that converter understands. Unknown nodes keep their text and are
 * reported.
 */
import { isPanelKind } from "@/lib/editor/validate-content";
import { escapeAttribute, escapeHtml } from "./html";

type AdfMark = { type: string; attrs?: Record<string, unknown> };
type AdfNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: AdfMark[];
  content?: AdfNode[];
};

export type AdfWarning = { code: string; message: string };
export type AdfResult = { html: string; warnings: AdfWarning[] };

const MARKS: Record<string, (inner: string, attrs?: Record<string, unknown>) => string> = {
  strong: (inner) => `<strong>${inner}</strong>`,
  em: (inner) => `<em>${inner}</em>`,
  code: (inner) => `<code>${inner}</code>`,
  strike: (inner) => `<s>${inner}</s>`,
  underline: (inner) => `<u>${inner}</u>`,
  link: (inner, attrs) => {
    const href = typeof attrs?.href === "string" ? attrs.href : "";
    return href ? `<a href="${escapeAttribute(href)}">${inner}</a>` : inner;
  },
};

export function adfToHtml(document: unknown): AdfResult {
  const warnings: AdfWarning[] = [];
  const seen = new Set<string>();
  const warn = (code: string, message: string) => {
    const id = `${code}:${message}`;
    if (seen.has(id)) return;
    seen.add(id);
    warnings.push({ code, message });
  };

  const inline = (node: AdfNode): string => {
    if (node.type === "text") {
      let html = escapeHtml(node.text ?? "");
      for (const mark of node.marks ?? []) {
        const render = MARKS[mark.type];
        if (render) html = render(html, mark.attrs);
        else warn("adf.mark-unknown", `Unknown mark "${mark.type}" dropped`);
      }
      return html;
    }
    switch (node.type) {
      case "hardBreak":
        return "<br>";
      case "mention": {
        const text = typeof node.attrs?.text === "string" ? node.attrs.text : "@unknown";
        return escapeHtml(text);
      }
      case "emoji":
      case "status":
      case "date": {
        const text = node.attrs?.text ?? node.attrs?.shortName ?? "";
        return escapeHtml(typeof text === "string" ? text : "");
      }
      case "inlineCard": {
        const url = typeof node.attrs?.url === "string" ? node.attrs.url : "";
        return url ? `<a href="${escapeAttribute(url)}">${escapeHtml(url)}</a>` : "";
      }
      case "mediaInline": {
        warn("adf.media", "Inline media is imported as a placeholder");
        return "[media]";
      }
      default:
        warn("adf.node-unknown", `Unknown inline ADF node "${node.type ?? "?"}" kept as text`);
        return blocks(node.content ?? []);
    }
  };

  const blocks = (nodes: AdfNode[]): string => nodes.map(block).join("");

  const block = (node: AdfNode): string => {
    switch (node.type) {
      case "doc":
        return blocks(node.content ?? []);
      case "paragraph":
        return `<p>${(node.content ?? []).map(inline).join("")}</p>`;
      case "heading": {
        const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
        return `<h${level}>${(node.content ?? []).map(inline).join("")}</h${level}>`;
      }
      case "blockquote":
        return `<blockquote>${blocks(node.content ?? [])}</blockquote>`;
      case "rule":
        return "<hr>";
      case "bulletList":
        return `<ul>${blocks(node.content ?? [])}</ul>`;
      case "orderedList":
        return `<ol>${blocks(node.content ?? [])}</ol>`;
      case "listItem":
        return `<li>${blocks(node.content ?? [])}</li>`;
      case "codeBlock": {
        const language = typeof node.attrs?.language === "string" ? node.attrs.language : "";
        const text = (node.content ?? []).map((child) => child.text ?? "").join("");
        return `<pre><code${language ? ` class="language-${escapeAttribute(language)}"` : ""}>${escapeHtml(text)}</code></pre>`;
      }
      case "table":
        return `<table>${blocks(node.content ?? [])}</table>`;
      case "tableRow":
        return `<tr>${blocks(node.content ?? [])}</tr>`;
      case "tableHeader":
        return `<th>${blocks(node.content ?? [])}</th>`;
      case "tableCell":
        return `<td>${blocks(node.content ?? [])}</td>`;
      case "panel": {
        const rawKind = typeof node.attrs?.panelType === "string" ? node.attrs.panelType : "info";
        const kind = isPanelKind(rawKind) ? rawKind : "info";
        return `<div data-panel="${kind}" class="wiki-panel">${blocks(node.content ?? [])}</div>`;
      }
      case "mediaSingle":
      case "mediaGroup": {
        const media = (node.content ?? []).filter((child) => child.type === "media");
        return media
          .map((child) => {
            const id = typeof child.attrs?.id === "string" ? child.attrs.id : "";
            const alt = typeof child.attrs?.alt === "string" ? child.attrs.alt : "";
            return `<img data-attachment-id="${escapeAttribute(id)}" alt="${escapeAttribute(alt)}">`;
          })
          .join("");
      }
      case "taskList":
        return `<ul data-task-list>${blocks(node.content ?? [])}</ul>`;
      case "taskItem": {
        const checked = node.attrs?.state === "DONE";
        return `<li data-checked="${checked}">${blocks(node.content ?? [])}</li>`;
      }
      case "expand":
      case "nestedExpand": {
        const title = typeof node.attrs?.title === "string" ? node.attrs.title : "";
        return `<blockquote>${title ? `<p><strong>${escapeHtml(title)}</strong></p>` : ""}${blocks(node.content ?? [])}</blockquote>`;
      }
      case "decisionList":
      case "decisionItem":
        return blocks(node.content ?? []);
      default: {
        if (node.content) {
          warn("adf.node-unknown", `Unknown ADF node "${node.type ?? "?"}" kept as content`);
          return blocks(node.content);
        }
        warn("adf.node-unknown", `Unknown ADF node "${node.type ?? "?"}" dropped`);
        return "";
      }
    }
  };

  return { html: block(document as AdfNode), warnings };
}
