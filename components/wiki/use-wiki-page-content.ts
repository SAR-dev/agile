"use client";

import { generateHTML, type JSONContent } from "@tiptap/react";
import * as React from "react";
import { contentExtensions } from "@/components/wiki/editor/extensions";
import type { OutlineItem } from "@/components/wiki/outline";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

/** A text selection in the rendered content: plain-text offsets plus the quoted text. */
type ContentSelection = { from: number; to: number; quote: string; top: number; left: number };

/** Plain-text offsets of a DOM selection range, measured over the rendered content's text nodes. */
function selectionOffsets(root: HTMLElement, range: Range): { from: number; to: number } | null {
  let from: number | null = null;
  let to: number | null = null;
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const length = text.nodeValue?.length ?? 0;
    if (range.intersectsNode(text)) {
      if (from === null) from = total + (text === range.startContainer ? range.startOffset : 0);
      to = total + (text === range.endContainer ? range.endOffset : length);
    }
    total += length;
  }
  if (from === null || to === null || from >= to) return null;
  return { from, to };
}

/**
 * Everything the rendered wiki page needs from its HTML: TipTap-generated
 * sanitized markup, the heading outline, and the text-selection anchor used
 * for inline comments. The ref callback, outline scan and selection capture
 * share one content node, so they live in one hook to preserve ordering.
 */
export function useWikiPageContent(
  contentJson: Record<string, unknown> | null,
  issueLookup?: ReadonlyMap<string, { title: string; status: string }>,
) {
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [outline, setOutline] = React.useState<OutlineItem[]>([]);
  const [anchor, setAnchor] = React.useState<ContentSelection | null>(null);
  const [anchorOpen, setAnchorOpen] = React.useState(false);
  const [anchorDraft, setAnchorDraft] = React.useState("");
  // generateHTML (ProseMirror's DOMSerializer) and sanitizeHtml (DOMParser) both need
  // the browser DOM, so SSR renders the empty state and the content fills in after hydration.
  const [html, setHtml] = React.useState("");
  React.useEffect(() => {
    if (contentJson) setHtml(sanitizeHtml(generateHTML(contentJson as JSONContent, contentExtensions)));
  }, [contentJson]);

  React.useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root || !html) return;
    const items: OutlineItem[] = [];
    root.querySelectorAll("h1, h2, h3").forEach((heading, index) => {
      const id = `heading-${index}`;
      heading.id = id;
      const level = heading.tagName === "H1" ? 1 : heading.tagName === "H2" ? 2 : 3;
      items.push({ id, title: heading.textContent ?? "", level });
    });
    setOutline(items);
  }, [html]);

  // Refresh issue chips from the page's related-issue data so titles/statuses stay
  // current; chips whose issue is gone or inaccessible turn muted instead of linking.
  React.useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root || !html || !issueLookup) return;
    root.querySelectorAll<HTMLElement>("[data-issue]").forEach((chip) => {
      const key = `${chip.getAttribute("data-project-key") ?? ""}-${chip.getAttribute("data-number") ?? ""}`;
      const hit = issueLookup.get(key);
      if (!hit) {
        chip.classList.add("is-missing");
        return;
      }
      chip.setAttribute("data-status", hit.status);
      let titleEl = chip.querySelector(".issue-chip-title");
      if (!titleEl) {
        titleEl = document.createElement("span");
        titleEl.className = "issue-chip-title";
        chip.append(titleEl);
      }
      titleEl.textContent = hit.title;
    });
  }, [html, issueLookup]);

  /** Capture a text selection in the rendered content and show the inline-comment button. */
  const onContentSelectEnd = React.useCallback(() => {
    const root = contentRef.current;
    const selection = window.getSelection();
    if (!root || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
      setAnchor(null);
      return;
    }
    const range = selection.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
      setAnchor(null);
      return;
    }
    const quote = selection.toString().trim();
    const offsets = quote ? selectionOffsets(root, range) : null;
    if (!offsets) {
      setAnchor(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    setAnchor({ ...offsets, quote: quote.slice(0, 1000), top: Math.max(8, rect.top - 40), left: rect.left + rect.width / 2 });
  }, []);

  // Selection listeners are attached to the content node directly (not as JSX
  // handlers) so the rendered content stays a static element in the markup.
  const contentRefCallback = React.useCallback(
    (node: HTMLDivElement | null) => {
      contentRef.current = node;
      if (!node) return;
      node.addEventListener("mouseup", onContentSelectEnd);
      node.addEventListener("keyup", onContentSelectEnd);
      return () => {
        node.removeEventListener("mouseup", onContentSelectEnd);
        node.removeEventListener("keyup", onContentSelectEnd);
      };
    },
    [onContentSelectEnd],
  );

  // The floating button is positioned at the selection; any scroll invalidates it.
  React.useEffect(() => {
    if (!anchor) return;
    const clear = () => setAnchor(null);
    window.addEventListener("scroll", clear, true);
    return () => window.removeEventListener("scroll", clear, true);
  }, [anchor]);

  return { html, outline, contentRefCallback, anchor, setAnchor, anchorOpen, setAnchorOpen, anchorDraft, setAnchorDraft };
}
