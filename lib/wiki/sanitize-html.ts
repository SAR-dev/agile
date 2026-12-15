/**
 * Sanitizes TipTap-generated HTML for read-only rendering.
 *
 * The markup structure is constrained by the editor extensions, but attribute
 * values (link hrefs, image sources) come from untrusted input, so we
 * allowlist tags and attributes and drop unsafe URLs (plan §8: "sanitize
 * rich text on render").
 */
import { isPanelKind } from "@/lib/editor/validate-content";

const ALLOWED_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "em",
  "s",
  "u",
  "a",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "br",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "img",
  "input",
  "div",
]);

const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ["href", "title"],
  img: ["src", "alt", "title", "loading", "decoding"],
  input: ["type", "disabled"],
  ol: ["start"],
  li: ["data-checked"],
  th: ["colspan", "rowspan"],
  td: ["colspan", "rowspan"],
  div: ["data-panel", "class"],
};

/**
 * Client-rendered diagrams (Mermaid) arrive as inline SVG. A safe subset is
 * kept — geometry/text/markers/gradients only — while script, style,
 * foreignObject, animation and link/image elements (the XSS/active-content
 * vectors in SVG) are removed with their subtree. Attribute values are
 * allowlisted too: no event handlers, no `style`, no `class` (a class such as
 * "fixed" would pull page utilities onto diagram elements), and paint/href
 * references may only point at same-document fragments (`url(#id)`, `#id`).
 */
const SVG_TAGS = new Set([
  "svg",
  "g",
  "defs",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "title",
  "desc",
  "marker",
  "clippath",
  "use",
  "lineargradient",
  "radialgradient",
  "stop",
]);
const SVG_DROP_TAGS = new Set(["script", "style", "foreignobject", "animate", "set", "animatemotion", "animatetransform", "image", "a"]);
const SVG_ATTRS = new Set([
  "viewbox",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "transform",
  "d",
  "x",
  "y",
  "width",
  "height",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "text-anchor",
  "dominant-baseline",
  "dy",
  "dx",
  "id",
  "offset",
  "stop-color",
  "stop-opacity",
  "marker-start",
  "marker-mid",
  "marker-end",
  "refx",
  "refy",
  "markerwidth",
  "markerheight",
  "orient",
  "clip-path",
  "href",
  "role",
  "aria-label",
  "font-size",
  "font-family",
  "font-weight",
  "textLength",
  "lengthAdjust",
  "preserveaspectratio",
  "xmlns",
]);

function isSafePaint(value: string): boolean {
  const v = value.trim();
  if (/javascript:|expression|url\s*\(/i.test(v)) return /^url\(#[-\w]+\)$/i.test(v);
  return true;
}

function sanitizeSvgElement(element: Element, document: Document): void {
  for (const attr of Array.from(element.attributes)) {
    const name = attr.name.toLowerCase();
    const value = attr.value;
    if (!SVG_ATTRS.has(name) && !SVG_ATTRS.has(attr.name)) {
      element.removeAttribute(attr.name);
      continue;
    }
    if (name === "href" && !/^#[-\w.:]*$/.test(value.trim())) element.removeAttribute(attr.name);
    else if ((name === "fill" || name === "stroke" || name === "clip-path" || name.startsWith("marker-")) && !isSafePaint(value))
      element.removeAttribute(attr.name);
    else if (name === "id" && !/^[A-Za-z][-\w.:]*$/.test(value)) element.removeAttribute(attr.name);
  }
  sanitizeElementChildren(element, document);
}

/** http(s), mailto, or same-site relative references only. */
const SAFE_URL = /^(https?:|mailto:|\/|\.\/|\.\.\/|#|\?)/i;

/** Protocol-relative `//host` matches the `/` branch above but leaves the site — reject it explicitly. */
function isSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  // Browsers normalize backslashes/control chars in special-scheme URLs,
  // so `/\evil.example` or `/\t/evil.example` would leave the site.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control chars are exactly what this rejects
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return false;
  return !trimmed.startsWith("//") && SAFE_URL.test(trimmed);
}

function sanitizeElement(element: Element, document: Document): void {
  const tag = element.tagName.toLowerCase();
  // SVG branch is namespace-scoped: an HTML `<a>`/`<title>` must not be treated as SVG.
  if (element.namespaceURI?.includes("svg")) {
    if (SVG_DROP_TAGS.has(tag)) {
      element.remove();
      return;
    }
    if (SVG_TAGS.has(tag)) {
      sanitizeSvgElement(element, document);
      return;
    }
    // Unknown SVG container: unwrap, keeping sanitized children.
    sanitizeElementChildren(element, document);
    element.replaceWith(...Array.from(element.childNodes));
    return;
  }
  if (tag === "div") {
    if (element.hasAttribute("data-link-embed")) {
      // Link embed cards are the other allowed divs: keep only the validated
      // target URL, force the class, and let the generic rules below handle
      // the anchor/image/spans inside.
      const url = element.getAttribute("data-url") ?? "";
      if (!/^https?:\/\//i.test(url) || /:\/\/(?:[^/?#]*@)/.test(url)) {
        sanitizeElementChildren(element, document);
        element.replaceWith(...Array.from(element.childNodes));
        return;
      }
      element.setAttribute("class", "wiki-link-embed");
      for (const attr of Array.from(element.attributes)) {
        const name = attr.name.toLowerCase();
        if (!["class", "data-link-embed", "data-url"].includes(name)) element.removeAttribute(attr.name);
      }
      sanitizeElementChildren(element, document);
      return;
    }
    // Panels are the only other allowed divs: `<div data-panel="<kind>">` with an
    // allowlisted kind. Anything else is unwrapped, keeping its children.
    if (!isPanelKind(element.getAttribute("data-panel"))) {
      sanitizeElementChildren(element, document);
      element.replaceWith(...Array.from(element.childNodes));
      return;
    }
    element.setAttribute("class", "wiki-panel");
  }
  if (tag === "span") {
    // Issue chips are the only allowed spans: the outer chip keeps validated
    // data attributes, its key/title sub-spans keep their class. Anything else
    // is unwrapped, keeping its children.
    const cls = element.getAttribute("class") ?? "";
    const isChip = element.hasAttribute("data-issue");
    const isChipPart =
      element.parentElement?.hasAttribute("data-issue") === true && (cls === "issue-chip-key" || cls === "issue-chip-title");
    const isEmbedPart =
      element.closest("[data-link-embed]") !== null &&
      ["wiki-link-embed-link", "wiki-link-embed-body", "wiki-link-embed-title", "wiki-link-embed-desc", "wiki-link-embed-host"].includes(
        cls,
      );
    if (!isChip && !isChipPart && !isEmbedPart) {
      sanitizeElementChildren(element, document);
      element.replaceWith(...Array.from(element.childNodes));
      return;
    }
    if (isChip) {
      const projectKey = element.getAttribute("data-project-key") ?? "";
      const number = element.getAttribute("data-number") ?? "";
      if (!/^[A-Z][A-Z0-9]{0,9}$/.test(projectKey) || !/^\d+$/.test(number)) {
        sanitizeElementChildren(element, document);
        element.replaceWith(...Array.from(element.childNodes));
        return;
      }
      element.setAttribute("class", "issue-chip");
      const status = element.getAttribute("data-status");
      if (status !== "todo" && status !== "in_progress" && status !== "done") element.removeAttribute("data-status");
    } else {
      element.setAttribute("class", cls);
    }
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase();
      const allowed = isChip ? ["class", "data-issue", "data-project-key", "data-number", "data-status"].includes(name) : name === "class";
      if (!allowed) element.removeAttribute(attr.name);
    }
    sanitizeElementChildren(element, document);
    return;
  }
  if (!ALLOWED_TAGS.has(tag)) {
    // Unknown container: unwrap it, keeping the (sanitized) children.
    sanitizeElementChildren(element, document);
    element.replaceWith(...Array.from(element.childNodes));
    return;
  }
  for (const attr of Array.from(element.attributes)) {
    const name = attr.name.toLowerCase();
    const isUrl = name === "href" || name === "src";
    if (!ALLOWED_ATTRS[tag]?.includes(name) || (isUrl && !isSafeUrl(attr.value))) {
      element.removeAttribute(attr.name);
    }
  }
  if (tag === "a") {
    element.setAttribute("rel", "noreferrer noopener");
    const href = element.getAttribute("href") ?? "";
    if (href && !href.startsWith("#") && !href.startsWith("/")) element.setAttribute("target", "_blank");
  }
  sanitizeElementChildren(element, document);
}

function sanitizeElementChildren(element: Element, document: Document): void {
  for (const child of Array.from(element.children)) {
    sanitizeElement(child, document);
  }
}

export function sanitizeHtml(html: string): string {
  if (typeof document === "undefined") return "";
  const parsed = new DOMParser().parseFromString(html, "text/html");
  sanitizeElementChildren(parsed.body, document);
  return parsed.body.innerHTML;
}
