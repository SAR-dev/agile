import "server-only";

import { generateHTML, type JSONContent } from "@tiptap/core";
import { JSDOM } from "jsdom";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { sanitizeHtml } from "./sanitize-html";

/**
 * Server-side TipTap HTML rendering for wiki reading views.
 *
 * generateHTML (ProseMirror DOMSerializer) and sanitizeHtml (DOMParser)
 * both need a DOM, which Node lacks — previously the published page was
 * generated in a client effect, so reads flashed a false empty state and
 * paid the editor bundle on every view. A single lazily-created jsdom
 * instance provides the globals here; renderers are stateless per call,
 * so concurrent requests can share it safely.
 */
let dom: JSDOM | null = null;

function ensureDom(): void {
  if (dom) return;
  dom = new JSDOM("");
  const globals = globalThis as Record<string, unknown>;
  globals.window = dom.window;
  globals.document = dom.window.document;
  globals.DOMParser = dom.window.DOMParser;
  globals.Node = dom.window.Node;
  globals.Element = dom.window.Element;
  globals.HTMLElement = dom.window.HTMLElement;
  globals.NodeFilter = dom.window.NodeFilter;
}

/** Sanitized HTML for a page's stored TipTap JSON ("" when there is no content). */
export function renderWikiHtml(contentJson: Record<string, unknown> | null): string {
  if (!contentJson) return "";
  ensureDom();
  return sanitizeHtml(generateHTML(contentJson as JSONContent, contentExtensions));
}
