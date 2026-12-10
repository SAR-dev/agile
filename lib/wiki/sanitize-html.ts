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
  img: ["src", "alt", "title"],
  input: ["type", "disabled"],
  ol: ["start"],
  li: ["data-checked"],
  th: ["colspan", "rowspan"],
  td: ["colspan", "rowspan"],
  div: ["data-panel", "class"],
};

/** http(s), mailto, or same-site relative references only. */
const SAFE_URL = /^(https?:|mailto:|\/|\.\/|\.\.\/|#|\?)/i;

function sanitizeElement(element: Element, document: Document): void {
  const tag = element.tagName.toLowerCase();
  if (tag === "div") {
    // Panels are the only allowed divs: `<div data-panel="<kind>">` with an
    // allowlisted kind. Anything else is unwrapped, keeping its children.
    if (!isPanelKind(element.getAttribute("data-panel"))) {
      sanitizeElementChildren(element, document);
      element.replaceWith(...Array.from(element.children));
      return;
    }
    element.setAttribute("class", "wiki-panel");
  }
  if (!ALLOWED_TAGS.has(tag)) {
    // Unknown container: unwrap it, keeping the (sanitized) children.
    sanitizeElementChildren(element, document);
    element.replaceWith(...Array.from(element.children));
    return;
  }
  for (const attr of Array.from(element.attributes)) {
    const name = attr.name.toLowerCase();
    const isUrl = name === "href" || name === "src";
    if (!ALLOWED_ATTRS[tag]?.includes(name) || (isUrl && !SAFE_URL.test(attr.value.trim()))) {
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
