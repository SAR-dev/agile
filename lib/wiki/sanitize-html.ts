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
  "details",
  "summary",
  "mark",
]);

const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ["href", "title"],
  img: ["src", "alt", "title", "loading", "decoding"],
  input: ["type", "disabled", "checked"],
  ol: ["start"],
  ul: ["data-type"],
  li: ["data-checked", "data-type", "data-level"],
  th: ["colspan", "rowspan"],
  td: ["colspan", "rowspan"],
  div: ["data-panel", "class"],
  code: ["class"],
  mark: ["data-color"],
};

/** Video players only ever point at an attachment download of this site. */
const ATTACHMENT_DOWNLOAD_SRC = /^\/api\/attachments\/[0-9a-fA-F-]{36}\/download$/;
const ATTACHMENT_ID = /^[0-9a-fA-F-]{36}$/;

/** A CSS color as hex, for the hex and rgb() forms TipTap writes. */
function cssColorToHex(value: string): string | null {
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  const match = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (!match) return null;
  return `#${[match[1], match[2], match[3]].map((part) => Math.min(255, Number(part)).toString(16).padStart(2, "0")).join("")}`;
}

/** Removes every attribute except the listed ones. */
function keepOnlyAttributes(element: Element, allowed: readonly string[]): void {
  for (const attr of Array.from(element.attributes)) {
    if (!allowed.includes(attr.name.toLowerCase())) element.removeAttribute(attr.name);
  }
}

/** http(s), mailto, or same-site relative references only. */
const SAFE_URL = /^(https?:|mailto:|tel:|\/|\.\/|\.\.\/|#|\?)/i;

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
  if (tag === "a" && element.hasAttribute("data-page-link")) {
    // Page links: only a well-formed target id survives, and the href the resolver
    // wrote must stay a same-site wiki path. The visible label is plain text.
    if (!ATTACHMENT_ID.test(element.getAttribute("data-page-id") ?? "")) {
      sanitizeElementChildren(element, document);
      element.replaceWith(...Array.from(element.childNodes));
      return;
    }
    element.setAttribute("class", "wiki-page-link");
    if (!/^\/w\/[^/]+\/wiki\/[^/]+\/[0-9a-fA-F-]{36}$/.test(element.getAttribute("href") ?? "")) element.removeAttribute("href");
    const state = element.getAttribute("data-state");
    if (!["ok", "archived", "restricted", "deleted", "missing"].includes(state ?? "")) element.removeAttribute("data-state");
    keepOnlyAttributes(element, ["class", "data-page-link", "data-page-id", "data-state", "href"]);
    sanitizeElementChildren(element, document);
    return;
  }
  if (tag === "mark") {
    // Highlight: keep one color, from data-color or the style, re-emitted as hex.
    // TipTap writes rgb() plus `color: inherit`, which must not be trusted verbatim.
    const fromStyle = /background-color\s*:\s*([^;]+)/i.exec(element.getAttribute("style") ?? "")?.[1] ?? "";
    const color = cssColorToHex(element.getAttribute("data-color") ?? "") ?? cssColorToHex(fromStyle);
    if (color) {
      element.setAttribute("data-color", color);
      element.setAttribute("style", `background-color: ${color}`);
    } else {
      element.removeAttribute("data-color");
      element.removeAttribute("style");
    }
  }
  if (tag === "span" && element.hasAttribute("data-mention")) {
    // Mentions: keep the member reference (a UUID) and the visible @name text.
    if (!ATTACHMENT_ID.test(element.getAttribute("data-user-id") ?? "")) {
      sanitizeElementChildren(element, document);
      element.replaceWith(...Array.from(element.childNodes));
      return;
    }
    element.setAttribute("class", "mention");
    keepOnlyAttributes(element, ["class", "data-mention", "data-user-id"]);
    sanitizeElementChildren(element, document);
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
    if (element.hasAttribute("data-audio")) {
      // Audio blocks: same rules as video, the wrapper keeps only a well-formed attachment id.
      if (!ATTACHMENT_ID.test(element.getAttribute("data-attachment-id") ?? "")) {
        sanitizeElementChildren(element, document);
        element.replaceWith(...Array.from(element.childNodes));
        return;
      }
      element.setAttribute("class", "wiki-audio");
      keepOnlyAttributes(element, ["class", "data-audio", "data-attachment-id"]);
      sanitizeElementChildren(element, document);
      return;
    }
    if (element.hasAttribute("data-video")) {
      // Video blocks: keep only a well-formed attachment id and force the class;
      // the player and download link inside go through the generic rules below.
      if (!ATTACHMENT_ID.test(element.getAttribute("data-attachment-id") ?? "")) {
        sanitizeElementChildren(element, document);
        element.replaceWith(...Array.from(element.childNodes));
        return;
      }
      element.setAttribute("class", "wiki-video");
      keepOnlyAttributes(element, ["class", "data-video", "data-attachment-id"]);
      sanitizeElementChildren(element, document);
      return;
    }
    if (element.hasAttribute("data-toc-macro")) {
      // Table of contents: a plain list of in-page anchors, nothing else.
      element.setAttribute("class", "wiki-toc");
      keepOnlyAttributes(element, ["class", "data-toc-macro"]);
      sanitizeElementChildren(element, document);
      return;
    }
    if (element.hasAttribute("data-child-pages-macro")) {
      // Child pages: a plain list of same-site page links.
      element.setAttribute("class", "wiki-child-pages");
      keepOnlyAttributes(element, ["class", "data-child-pages-macro"]);
      sanitizeElementChildren(element, document);
      return;
    }
    if (element.parentElement?.tagName.toLowerCase() === "details" && element.getAttribute("class") === "wiki-collapsible-body") {
      // The body of a collapsible section, the only other div allowed.
      keepOnlyAttributes(element, ["class"]);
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
    // Ticket chips are the only allowed spans: the outer chip keeps validated
    // data attributes, its key/title sub-spans keep their class. Anything else
    // is unwrapped, keeping its children.
    const cls = element.getAttribute("class") ?? "";
    const isChip = element.hasAttribute("data-ticket");
    const isChipPart =
      element.parentElement?.hasAttribute("data-ticket") === true && (cls === "ticket-chip-key" || cls === "ticket-chip-title");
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
      element.setAttribute("class", "ticket-chip");
      const status = element.getAttribute("data-status");
      if (status !== "todo" && status !== "in_progress" && status !== "done") element.removeAttribute("data-status");
    } else {
      element.setAttribute("class", cls);
    }
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase();
      const allowed = isChip ? ["class", "data-ticket", "data-project-key", "data-number", "data-status"].includes(name) : name === "class";
      if (!allowed) element.removeAttribute(attr.name);
    }
    sanitizeElementChildren(element, document);
    return;
  }
  if (tag === "details") {
    // Collapsible sections only. `open` is dropped on purpose: they read closed.
    if (!element.hasAttribute("data-collapsible")) {
      sanitizeElementChildren(element, document);
      element.replaceWith(...Array.from(element.childNodes));
      return;
    }
    element.setAttribute("class", "wiki-collapsible");
    keepOnlyAttributes(element, ["class", "data-collapsible"]);
    sanitizeElementChildren(element, document);
    return;
  }
  if (tag === "audio") {
    // A bare player with native controls, pointed at an attachment and nothing else.
    if (!ATTACHMENT_DOWNLOAD_SRC.test(element.getAttribute("src") ?? "")) {
      element.remove();
      return;
    }
    keepOnlyAttributes(element, ["src"]);
    element.setAttribute("controls", "");
    element.setAttribute("preload", "metadata");
    element.setAttribute("class", "wiki-audio-player");
    element.replaceChildren();
    return;
  }
  if (tag === "video") {
    // A bare player with native controls, pointed at an attachment and nothing else.
    if (!ATTACHMENT_DOWNLOAD_SRC.test(element.getAttribute("src") ?? "")) {
      element.remove();
      return;
    }
    keepOnlyAttributes(element, ["src"]);
    element.setAttribute("controls", "");
    element.setAttribute("preload", "metadata");
    element.setAttribute("playsinline", "");
    element.setAttribute("class", "wiki-video-player");
    element.replaceChildren();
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
    // Heading anchor ids are assigned by the renderer (slug of the text); keep only that shape.
    if (name === "id" && /^h[1-6]$/.test(tag) && /^[\p{L}\p{N}-]{1,200}$/u.test(attr.value)) continue;
    if (name === "style") {
      // Only what TipTap writes: alignment on text blocks, a hex background on highlights.
      const align = /^\s*text-align\s*:\s*(left|center|right|justify)\s*;?\s*$/i.exec(attr.value)?.[1]?.toLowerCase();
      const background = /^\s*background-color\s*:\s*(#[0-9a-fA-F]{3,8})\s*;?\s*$/i.exec(attr.value)?.[1];
      if (align && /^(p|h[1-6])$/.test(tag)) element.setAttribute("style", `text-align: ${align}`);
      else if (background && tag === "mark") element.setAttribute("style", `background-color: ${background}`);
      else element.removeAttribute("style");
      continue;
    }
    if (!ALLOWED_ATTRS[tag]?.includes(name) || (isUrl && !isSafeUrl(attr.value))) {
      element.removeAttribute(attr.name);
    }
  }
  if (tag === "ul" && element.getAttribute("data-type") !== "taskList") element.removeAttribute("data-type");
  if (tag === "li") {
    if (element.getAttribute("data-type") !== "taskItem") element.removeAttribute("data-type");
    if (!["true", "false"].includes(element.getAttribute("data-checked") ?? "")) element.removeAttribute("data-checked");
  }
  if (tag === "input") {
    // A task-list checkbox only: its state is rendered, never toggled by the reader.
    if (element.getAttribute("type") !== "checkbox") {
      element.remove();
      return;
    }
    element.setAttribute("type", "checkbox");
    element.setAttribute("disabled", "");
    if (element.hasAttribute("checked")) element.setAttribute("checked", "");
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
