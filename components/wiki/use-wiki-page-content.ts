"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { decorateCodeBlocks } from "@/components/wiki/editor/code-blocks";
import type { OutlineItem } from "@/components/wiki/outline";
import { useResolvedTheme } from "@/lib/theme/use-resolved-theme";
import { headingIdsForTitles } from "@/lib/wiki/headings";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

/** Lucide `link-2` glyph, inlined because the anchor button is created as a DOM node. */
const LINK_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17H7A5 5 0 0 1 7 12h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/></svg>';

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
  ticketLookup: ReadonlyMap<string, { title: string; status: string }> | undefined,
  initialHtml?: string,
  /** Override the resolved theme (print view always renders light diagrams). */
  forceTheme?: "light" | "dark",
) {
  const copyLinkLabel = useTranslations("sharedUi.headingAnchor")("copyLink");
  const copyFailedLabel = useTranslations("common")("copyFailed");
  const te = useTranslations("editor");
  const resolvedTheme = useResolvedTheme();
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [outline, setOutline] = React.useState<OutlineItem[]>([]);
  const [anchor, setAnchor] = React.useState<ContentSelection | null>(null);
  const [anchorOpen, setAnchorOpen] = React.useState(false);
  const [anchorDraft, setAnchorDraft] = React.useState("");
  // HTML is generated + sanitized on the server (lib/wiki/render-html.ts,
  // jsdom-backed) and arrives as initialHtml, so the first client render
  // already shows the content — no empty flash, no TipTap on the read path.
  // The client still sanitizes on receipt (defense in depth, DOMParser).
  const [html, setHtml] = React.useState(() => (initialHtml ? sanitizeHtml(initialHtml) : ""));
  const [diagramsReady, setDiagramsReady] = React.useState<Promise<void>>(() => Promise.resolve());
  React.useEffect(() => {
    setHtml(initialHtml ? sanitizeHtml(initialHtml) : "");
  }, [initialHtml]);

  React.useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root || !html) return;
    // On first paint this is a no-op; on a theme change it restores the clean
    // sanitized HTML so Mermaid and PlantUML diagrams redraw with the new tokens.
    root.innerHTML = html;
    root.dataset.contentTheme = resolvedTheme;
    const headings = [...root.querySelectorAll("h1, h2, h3")];
    const ids = headingIdsForTitles(headings.map((heading) => heading.textContent ?? ""));
    const items: OutlineItem[] = headings.map((heading, index) => {
      const id = ids[index] ?? `heading-${index + 1}`;
      heading.id = id;
      heading.classList.add("group", "scroll-mt-20");
      // Copy-link button (C4), injected like the ticket-chip refresh below because
      // the content arrives as sanitized HTML, not React nodes. Guarded so a
      // re-run of this effect never adds a second button to the same heading.
      if (!heading.querySelector(":scope > button[data-heading-anchor]")) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.headingAnchor = "";
        button.setAttribute("aria-label", copyLinkLabel);
        button.className =
          "ml-1.5 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity outline-none group-hover:opacity-100 [@media(hover:none)]:opacity-100 focus-visible:opacity-100 hover:bg-accent";
        button.innerHTML = LINK_ICON_SVG;
        button.addEventListener("click", () => {
          void navigator.clipboard.writeText(`${window.location.pathname}#${id}`).catch(() => toast.error(copyFailedLabel));
        });
        heading.append(button);
      }
      const level = heading.tagName === "H1" ? 1 : heading.tagName === "H2" ? 2 : 3;
      return { id, title: heading.textContent ?? "", level };
    });
    setOutline(items);
    // Deep links (#heading-slug) land after hydration assigns the ids.
    const hash = window.location.hash.slice(1);
    if (hash && items.some((item) => item.id === hash)) {
      document.getElementById(hash)?.scrollIntoView({ block: "start" });
    }
  }, [html, copyLinkLabel, copyFailedLabel, resolvedTheme]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: resolvedTheme resets innerHTML in the preceding layout effect
  React.useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root || !html) return;
    setDiagramsReady(
      decorateCodeBlocks(
        root,
        {
          copy: te("copyCode"),
          preview: te("codePreview"),
          code: te("codeSource"),
          invalid: { mermaid: te("mermaidInvalid"), plantuml: te("plantumlInvalid") },
          onCopyError: () => toast.error(copyFailedLabel),
        },
        forceTheme ?? resolvedTheme,
      ),
    );
    // The server renders the video download link in English; relabel it for the reader.
    for (const link of root.querySelectorAll(".wiki-video > a")) link.textContent = te("videoDownload");
    for (const link of root.querySelectorAll(".wiki-audio > a")) link.textContent = te("audioDownload");
  }, [html, te, copyFailedLabel, forceTheme]);

  // Refresh ticket chips from the page's related-ticket data so titles/statuses stay
  // current; chips whose ticket is gone or inaccessible turn muted instead of linking.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resolvedTheme resets innerHTML in the preceding layout effect
  React.useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root || !html || !ticketLookup) return;
    root.querySelectorAll<HTMLElement>("[data-ticket]").forEach((chip) => {
      const key = `${chip.getAttribute("data-project-key") ?? ""}-${chip.getAttribute("data-number") ?? ""}`;
      const hit = ticketLookup.get(key);
      if (!hit) {
        chip.classList.add("is-missing");
        return;
      }
      chip.setAttribute("data-status", hit.status);
      let titleEl = chip.querySelector(".ticket-chip-title");
      if (!titleEl) {
        titleEl = document.createElement("span");
        titleEl.className = "ticket-chip-title";
        chip.append(titleEl);
      }
      titleEl.textContent = hit.title;
    });
  }, [html, ticketLookup, resolvedTheme]);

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

  return {
    html,
    contentRef,
    diagramsReady,
    outline,
    contentRefCallback,
    anchor,
    setAnchor,
    anchorOpen,
    setAnchorOpen,
    anchorDraft,
    setAnchorDraft,
  };
}
