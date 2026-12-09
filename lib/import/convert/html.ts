/**
 * Minimal, dependency-free HTML/XML parser for the importer.
 *
 * It only needs to handle markup the importer itself produces (from ADF or
 * Confluence storage) plus the XHTML-ish structures found in Confluence
 * exports. It never executes anything, drops script/style content entirely,
 * and is not a browser-grade HTML5 parser (no foster parenting, no quirks).
 */

export type HtmlText = { type: "text"; text: string };
export type HtmlElement = { type: "element"; tag: string; attrs: Record<string, string>; children: HtmlNode[] };
export type HtmlNode = HtmlText | HtmlElement;

const VOID_ELEMENTS = new Set(["area", "base", "br", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** Their content is never imported (and is skipped in one piece). */
const RAW_SKIP = new Set(["script", "style", "template", "noscript"]);
// In HTML, pre and code still parse their child tags; only textarea is RCDATA.
const RAW_TEXT = new Set(["textarea"]);
/** Opening one of these closes an open element of the same list implicitly. */
const AUTO_CLOSE: Record<string, string[]> = {
  li: ["li"],
  p: ["p"],
  td: ["td", "th"],
  th: ["td", "th"],
  tr: ["tr"],
  dt: ["dt", "dd"],
  dd: ["dt", "dd"],
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  copy: "©",
};

/** HTML5: out-of-range and surrogate code points decode to U+FFFD, never throw. */
function codePoint(value: number): string {
  const valid = Number.isInteger(value) && value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff);
  return valid ? String.fromCodePoint(value) : "\uFFFD";
}

export function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) return codePoint(Number.parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return codePoint(Number.parseInt(entity.slice(1), 10));
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

const escapeText = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (value: string) => escapeText(value).replace(/"/g, "&quot;");

export const escapeHtml = escapeText;
export const escapeAttribute = escapeAttr;

export function parseHtml(input: string): HtmlElement {
  const root: HtmlElement = { type: "element", tag: "#root", attrs: {}, children: [] };
  const stack: HtmlElement[] = [root];
  let index = 0;

  const current = () => stack[stack.length - 1] as HtmlElement;
  const pushText = (text: string) => {
    if (!text) return;
    const parent = current();
    const previous = parent.children[parent.children.length - 1];
    if (previous?.type === "text") previous.text += text;
    else parent.children.push({ type: "text", text });
  };
  const close = (tag: string) => {
    for (let depth = stack.length - 1; depth > 0; depth -= 1) {
      if (stack[depth]?.tag === tag) {
        stack.length = depth;
        return;
      }
    }
  };

  while (index < input.length) {
    const open = input.indexOf("<", index);
    if (open === -1) {
      pushText(decodeEntities(input.slice(index)));
      break;
    }
    if (open > index) pushText(decodeEntities(input.slice(index, open)));

    if (input.startsWith("<!--", open)) {
      const end = input.indexOf("-->", open + 4);
      index = end === -1 ? input.length : end + 3;
      continue;
    }
    if (input.startsWith("<![CDATA[", open)) {
      const end = input.indexOf("]]>", open + 9);
      pushText(input.slice(open + 9, end === -1 ? input.length : end));
      index = end === -1 ? input.length : end + 3;
      continue;
    }
    if (input[open + 1] === "!" || input[open + 1] === "?") {
      const end = input.indexOf(">", open);
      index = end === -1 ? input.length : end + 1;
      continue;
    }

    const closeMatch = /^<\/\s*([a-zA-Z][\w:-]*)\s*>/.exec(input.slice(open));
    if (closeMatch) {
      close((closeMatch[1] ?? "").toLowerCase());
      index = open + closeMatch[0].length;
      continue;
    }

    const tagMatch = /^<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/.exec(input.slice(open));
    if (!tagMatch) {
      // A stray "<" is text, not markup.
      pushText("<");
      index = open + 1;
      continue;
    }
    const tag = (tagMatch[1] ?? "").toLowerCase();
    const attrsText = tagMatch[2] ?? "";
    const selfClosing = tagMatch[3] === "/";
    index = open + tagMatch[0].length;

    if (RAW_SKIP.has(tag)) {
      const end = input.toLowerCase().indexOf(`</${tag}`, index);
      index = end === -1 ? input.length : end;
      continue;
    }

    const attrs: Record<string, string> = {};
    for (const match of attrsText.matchAll(/([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
      attrs[(match[1] ?? "").toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
    }

    // Only close an implicitly ended element when it is the current node:
    // <li> inside a nested <ul> must not close the outer item.
    for (const autoClose of AUTO_CLOSE[tag] ?? []) {
      if (current().tag === autoClose) stack.pop();
    }
    const element: HtmlElement = { type: "element", tag, attrs, children: [] };
    current().children.push(element);
    if (VOID_ELEMENTS.has(tag) || selfClosing) continue;

    if (RAW_TEXT.has(tag)) {
      const end = input.toLowerCase().indexOf(`</${tag}`, index);
      const raw = input.slice(index, end === -1 ? input.length : end);
      if (raw) element.children.push({ type: "text", text: decodeEntities(raw) });
      index = end === -1 ? input.length : end;
      close(tag);
      continue;
    }
    stack.push(element);
  }
  return root;
}

export function textContent(node: HtmlNode): string {
  return node.type === "text" ? node.text : node.children.map(textContent).join("");
}

export function findChild(node: HtmlElement, tag: string): HtmlElement | undefined {
  return node.children.find((child): child is HtmlElement => child.type === "element" && child.tag === tag);
}

export function toHtml(node: HtmlNode): string {
  if (node.type === "text") return escapeText(node.text);
  if (node.tag === "#root") return node.children.map(toHtml).join("");
  const attrs = Object.entries(node.attrs)
    .map(([name, value]) => (value === "" ? ` ${name}` : ` ${name}="${escapeAttr(value)}"`))
    .join("");
  if (VOID_ELEMENTS.has(node.tag)) return `<${node.tag}${attrs}>`;
  return `<${node.tag}${attrs}>${node.children.map(toHtml).join("")}</${node.tag}>`;
}
