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
  code: ["class"],
};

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
  // The only class kept on code is its highlight language.
  if (tag === "code" && !/^language-[\w+#-]{1,30}$/.test(element.getAttribute("class") ?? "")) {
    element.removeAttribute("class");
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
