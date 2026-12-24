/**
 * Shared HTML → TipTap converter for imported content.
 *
 * The output always satisfies the rules enforced by `descriptionJsonSchema`
 * (lib/tickets/description.ts): allow-listed nodes and marks, depth/node/text
 * limits, safe link hrefs and attachment-only image sources. Anything that
 * cannot be represented is dropped with a warning, never silently.
 */
import { isPanelKind } from "@/lib/editor/validate-content";
import { type HtmlElement, type HtmlNode, parseHtml } from "./html";

export const MAX_DEPTH = 20;
export const MAX_NODES = 4000;
export const MAX_TEXT = 20_000;
export const MAX_JSON_CHARS = 400_000;

export type ConvertWarning = { code: string; message: string };
export type TipTapMark = { type: string; attrs?: Record<string, unknown> };
export type TipTapNode = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: TipTapMark[]; content?: TipTapNode[] };
export type TipTapDoc = { type: "doc"; content: TipTapNode[] };
export type ConvertResult = { json: TipTapDoc; warnings: ConvertWarning[]; truncated: boolean };

export type ConvertOptions = {
  /** Resolves an image to a servable URL, or null to drop it with a warning. */
  imageSrc?: (attrs: Record<string, string>) => string | null;
  /** Extra tag-level hook for source-specific placeholders (e.g. Confluence page links). */
  onElement?: (element: HtmlElement) => HtmlNode[] | null;
};

const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/|#)/i;
const ATTACHMENT_SRC = /^\/api\/attachments\/[0-9a-fA-F-]{36}\/download$/;
const BLOCK_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "pre",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "hr",
  "div",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "figure",
  "figcaption",
  "dl",
  "dt",
  "dd",
]);

type MarkState = { bold?: true; italic?: true; code?: true; strike?: true; underline?: true; link?: string };

function marksFrom(state: MarkState): TipTapMark[] {
  const marks: TipTapMark[] = [];
  if (state.bold) marks.push({ type: "bold" });
  if (state.italic) marks.push({ type: "italic" });
  if (state.code) marks.push({ type: "code" });
  if (state.strike) marks.push({ type: "strike" });
  if (state.underline) marks.push({ type: "underline" });
  if (state.link) marks.push({ type: "link", attrs: { href: state.link } });
  return marks;
}

function markTransition(tag: string, attrs: Record<string, string>, state: MarkState): MarkState | null {
  switch (tag) {
    case "strong":
    case "b":
      return { ...state, bold: true };
    case "em":
    case "i":
      return { ...state, italic: true };
    case "code":
      return { ...state, code: true };
    case "s":
    case "strike":
    case "del":
      return { ...state, strike: true };
    case "u":
      return { ...state, underline: true };
    case "a": {
      const href = (attrs.href ?? "").trim();
      return SAFE_HREF.test(href) ? { ...state, link: href } : null;
    }
    default:
      return null;
  }
}

export function htmlToTiptap(input: string | HtmlElement, options: ConvertOptions = {}): ConvertResult {
  const root = typeof input === "string" ? parseHtml(input) : input;
  const warnings: ConvertWarning[] = [];
  const warn = (code: string, message: string) => {
    if (!warnings.some((warning) => warning.code === code && warning.message === message)) warnings.push({ code, message });
  };
  let nodes = 0;
  let textLength = 0;
  let truncated = false;

  const budget = (): boolean => {
    if (nodes >= MAX_NODES || textLength >= MAX_TEXT) {
      truncated = true;
      return false;
    }
    return true;
  };

  const inline = (children: HtmlNode[], state: MarkState): TipTapNode[] => {
    const out: TipTapNode[] = [];
    for (const child of children) {
      if (child.type === "text") {
        const text = child.text.replace(/\s+/g, " ");
        if (!text.trim()) {
          if (out.length > 0) out.push({ type: "text", text: " ", ...(marksFrom(state).length ? { marks: marksFrom(state) } : {}) });
          continue;
        }
        if (!budget()) return out;
        textLength += text.length;
        nodes += 1;
        out.push({ type: "text", text, ...(marksFrom(state).length ? { marks: marksFrom(state) } : {}) });
        continue;
      }
      const { tag, attrs } = child;
      if (tag === "br") out.push({ type: "hardBreak" });
      else if (tag === "img") {
        const src = options.imageSrc?.(attrs) ?? attrs.src ?? "";
        if (ATTACHMENT_SRC.test(src)) out.push({ type: "image", attrs: { src } });
        else warn("image.unresolved", `Image "${attrs.alt ?? attrs.src ?? attrs["data-attachment"] ?? "unknown"}" has no attachment yet`);
      } else if (BLOCK_TAGS.has(tag)) {
        // A block inside inline context: keep its inline content, mark the boundary.
        const blocks = block([child], state, 1);
        for (const node of blocks) {
          if (node.type === "paragraph") out.push(...(node.content ?? []));
          else out.push({ type: "hardBreak" });
        }
      } else {
        const transition = markTransition(tag, attrs, state);
        const replaced = options.onElement?.(child);
        if (replaced) out.push(...inline(replaced, state));
        else out.push(...inline(child.children, transition ?? state));
        if (!transition && tag === "a") warn("link.unsafe", `Unsafe link "${attrs.href ?? ""}" kept as text`);
      }
    }
    return out;
  };

  const block = (children: HtmlNode[], state: MarkState, depth: number): TipTapNode[] => {
    const out: TipTapNode[] = [];
    if (depth > MAX_DEPTH) {
      warn("content.too-deep", `Content deeper than ${MAX_DEPTH} levels was dropped`);
      truncated = true;
      return out;
    }
    let pendingInline: TipTapNode[] = [];
    const flush = () => {
      if (pendingInline.length === 0) return;
      // Trim surrounding whitespace at paragraph boundaries.
      const first = pendingInline[0];
      const last = pendingInline[pendingInline.length - 1];
      if (first?.type === "text") first.text = first.text?.replace(/^ /, "");
      if (last?.type === "text") last.text = last.text?.replace(/ $/, "");
      if (pendingInline.some((node) => node.type !== "hardBreak" && (node.text?.trim() || node.type !== "text"))) {
        out.push({ type: "paragraph", content: pendingInline });
        nodes += 1;
      }
      pendingInline = [];
    };
    const add = (node: TipTapNode | null) => {
      if (!node) return;
      if (!budget()) return;
      out.push(node);
      nodes += 1;
    };

    for (const child of children) {
      if (child.type === "text") {
        pendingInline.push(...inline([child], state));
        continue;
      }
      const { tag, attrs } = child;
      if (tag === "#root" || tag === "html" || tag === "body") {
        flush();
        out.push(...block(child.children, state, depth));
        continue;
      }
      const transition = markTransition(tag, attrs, state);
      if (transition) {
        pendingInline.push(...inline(child.children, transition));
        continue;
      }
      const replaced = options.onElement?.(child);
      if (replaced) {
        for (const node of replaced) pendingInline.push(...inline([node], state));
        continue;
      }
      switch (tag) {
        case "div": {
          // Panels arrive as `<div data-panel="<kind>">` from the ADF/storage
          // converters; every other div is a plain paragraph wrapper.
          const kind = attrs["data-panel"];
          if (kind !== undefined) {
            flush();
            const panelKind = isPanelKind(kind) ? kind : "info";
            if (!isPanelKind(kind)) warn("panel.kind", `Unknown panel kind "${kind}" imported as info`);
            const content = block(child.children, state, depth + 1);
            add({ type: "panel", attrs: { kind: panelKind }, content: content.length > 0 ? content : [{ type: "paragraph" }] });
            break;
          }
          flush();
          const divContent = inline(child.children, state);
          if (divContent.length > 0) add({ type: "paragraph", content: divContent });
          break;
        }
        case "p":
        case "section":
        case "article":
        case "header":
        case "footer":
        case "main":
        case "aside":
        case "figure":
        case "figcaption":
        case "dl":
        case "dt":
        case "dd": {
          flush();
          const content = inline(child.children, state);
          if (content.length > 0) add({ type: "paragraph", content });
          break;
        }
        case "h1":
        case "h2":
        case "h3":
        case "h4":
        case "h5":
        case "h6": {
          flush();
          add({ type: "heading", attrs: { level: Number(tag[1]) }, content: inline(child.children, state) });
          break;
        }
        case "hr":
          flush();
          add({ type: "horizontalRule" });
          break;
        case "blockquote": {
          flush();
          add({ type: "blockquote", content: block(child.children, state, depth + 1) });
          break;
        }
        case "pre": {
          flush();
          const code = child.children.find((node): node is HtmlElement => node.type === "element" && node.tag === "code");
          const raw = child.children
            .map((node) =>
              node.type === "text" ? node.text : node.children.map((inner) => (inner.type === "text" ? inner.text : "")).join(""),
            )
            .join("");
          const language = code?.attrs.class?.match(/language-([\w-]+)/)?.[1] ?? attrs["data-language"] ?? null;
          // Text nodes are already entity-decoded by the parser.
          const text = raw.replace(/\n$/, "");
          if (!budget()) break;
          textLength += text.length;
          add({ type: "codeBlock", attrs: language ? { language } : {}, content: text ? [{ type: "text", text }] : [] });
          break;
        }
        case "ul":
        case "ol": {
          flush();
          const isTask =
            attrs["data-task-list"] !== undefined ||
            child.children.some((item) => item.type === "element" && item.tag === "li" && item.attrs["data-checked"] !== undefined);
          const items: TipTapNode[] = [];
          for (const item of child.children) {
            if (item.type !== "element" || item.tag !== "li") continue;
            const inner = block(item.children, state, depth + 2);
            const checked = item.attrs["data-checked"];
            if (isTask) {
              items.push({
                type: "taskItem",
                attrs: { checked: checked === "true" || checked === "checked" },
                content: inner.length ? inner : [{ type: "paragraph" }],
              });
            } else {
              items.push({ type: "listItem", content: inner.length ? inner : [{ type: "paragraph" }] });
            }
          }
          add({ type: isTask ? "taskList" : tag === "ul" ? "bulletList" : "orderedList", content: items });
          break;
        }
        case "table": {
          flush();
          const rows: TipTapNode[] = [];
          const walkRows = (node: HtmlElement) => {
            for (const row of node.children) {
              if (row.type !== "element") continue;
              if (row.tag === "tr") {
                const cells: TipTapNode[] = [];
                for (const cell of row.children) {
                  if (cell.type !== "element" || (cell.tag !== "td" && cell.tag !== "th")) continue;
                  cells.push({
                    type: cell.tag === "th" ? "tableHeader" : "tableCell",
                    content: block(cell.children, state, depth + 2).length
                      ? block(cell.children, state, depth + 2)
                      : [{ type: "paragraph" }],
                  });
                }
                rows.push({ type: "tableRow", content: cells });
              } else if (["thead", "tbody", "tfoot"].includes(row.tag)) {
                walkRows(row);
              }
            }
          };
          walkRows(child);
          if (rows.length > 0) add({ type: "table", content: rows });
          else warn("table.empty", "A table without rows was dropped");
          break;
        }
        case "img": {
          const src = options.imageSrc?.(attrs) ?? attrs.src ?? "";
          if (ATTACHMENT_SRC.test(src)) add({ type: "image", attrs: { src } });
          else warn("image.unresolved", `Image "${attrs.alt ?? attrs.src ?? "unknown"}" has no attachment yet`);
          break;
        }
        default: {
          // Unknown wrapper (span, ac:*, strong inside a block): keep its content.
          if (!transition && tag === "a") warn("link.unsafe", `Unsafe link "${attrs.href ?? ""}" kept as text`);
          out.push(...block(child.children, transition ?? state, depth + 1));
        }
      }
    }
    flush();
    return out;
  };

  const doc: TipTapDoc = { type: "doc", content: block(root.children, {}, 1) };

  // The JSON size limit depends on the serialised document, so trim whole blocks.
  let serialised = JSON.stringify(doc);
  while (serialised.length > MAX_JSON_CHARS && doc.content.length > 1) {
    doc.content.pop();
    truncated = true;
    warn("content.truncated", "Content exceeded the size limit and was truncated");
    serialised = JSON.stringify(doc);
  }
  if (truncated && !warnings.some((warning) => warning.code === "content.truncated")) {
    warn("content.truncated", "Content exceeded the import limits and was truncated");
  }
  return { json: doc, warnings, truncated };
}
