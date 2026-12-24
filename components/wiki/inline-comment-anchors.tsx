"use client";

import { useTranslations } from "next-intl";
import * as React from "react";

const MARK_SELECTOR = "mark[data-comment-anchor]";

/** The comment fields the markers need; `PageCommentView` satisfies it. */
export type AnchorComment = {
  id: string;
  anchor: { from: number; to: number; quote: string } | null;
  resolved: boolean;
};

export type AnchorRange = { id: string; from: number; to: number; resolved: boolean };

/** Every text node under `root`, with its start offset in the root's plain text (the same walk the capture uses). */
export function textNodeOffsets(root: Node): { node: Text; start: number }[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; start: number }[] = [];
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    nodes.push({ node: text, start: offset });
    offset += text.nodeValue?.length ?? 0;
  }
  return nodes;
}

/**
 * Stored anchors to ranges in the current text. The offsets are kept when the
 * quote still matches there (the page has not changed); otherwise the quote's
 * first occurrence is used, so an edited page does not lose the thread.
 */
export function resolveAnchors(root: Node, comments: readonly AnchorComment[]): AnchorRange[] {
  const nodes = textNodeOffsets(root);
  const full = nodes.map(({ node }) => node.nodeValue ?? "").join("");
  const ranges: AnchorRange[] = [];
  for (const comment of comments) {
    if (!comment.anchor) continue;
    const { from, to, quote } = comment.anchor;
    if (to > from && full.slice(from, to) === quote) {
      ranges.push({ id: comment.id, from, to, resolved: comment.resolved });
      continue;
    }
    const at = quote ? full.indexOf(quote) : -1;
    if (at >= 0) ranges.push({ id: comment.id, from: at, to: at + quote.length, resolved: comment.resolved });
  }
  return ranges;
}

/** Remove markers added by a previous run, keeping their text. */
export function unwrapAnchors(root: Element): void {
  for (const mark of [...root.querySelectorAll(MARK_SELECTOR)]) {
    const parent = mark.parentNode;
    if (!parent) continue;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
  }
}

/**
 * Wrap each range in `<mark data-comment-anchor="id…">` segments. Overlapping
 * ranges share a segment, which carries every id that covers it.
 */
export function wrapAnchors(root: Element, ranges: readonly AnchorRange[]): void {
  if (ranges.length === 0) return;
  const byId = new Map(ranges.map((range) => [range.id, range]));
  for (const { node, start } of textNodeOffsets(root)) {
    const length = node.nodeValue?.length ?? 0;
    const end = start + length;
    const hits = ranges.filter((range) => range.from < end && range.to > start);
    if (hits.length === 0) continue;
    const cuts = new Set<number>([0, length]);
    for (const range of hits) {
      cuts.add(Math.max(0, range.from - start));
      cuts.add(Math.min(length, range.to - start));
    }
    const points = [...cuts].sort((a, b) => a - b);
    const text = node.nodeValue ?? "";
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < points.length - 1; i += 1) {
      const from = points[i] ?? 0;
      const to = points[i + 1] ?? 0;
      if (from === to) continue;
      const ids = hits.filter((range) => range.from <= start + from && range.to >= start + to).map((range) => range.id);
      const piece = text.slice(from, to);
      if (ids.length === 0) {
        fragment.append(document.createTextNode(piece));
        continue;
      }
      const mark = document.createElement("mark");
      mark.dataset.commentAnchor = ids.join(" ");
      mark.dataset.commentResolved = String(ids.every((id) => byId.get(id)?.resolved));
      mark.className = "comment-anchor";
      mark.textContent = piece;
      fragment.append(mark);
    }
    node.parentNode?.replaceChild(fragment, node);
  }
}

/**
 * Draws the anchored comments into the rendered reading text and links a marker
 * back to its thread in the comment list. Re-runs when the HTML or the loaded
 * comments change, and always restores the plain text first.
 */
export function InlineCommentAnchors({
  containerRef,
  comments,
  html,
  onOpenClosed,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  comments: readonly AnchorComment[];
  /** The rendered HTML, a dependency so the effect runs after new content lands. */
  html: string;
  /** The marker's thread is closed and not on screen: show it. Keep the identity stable. */
  onOpenClosed?: (id: string) => void;
}) {
  const t = useTranslations("wikiPage");
  const label = t("openAnchorComment");

  // biome-ignore lint/correctness/useExhaustiveDependencies: `html` is the trigger - the content is re-rendered before the markers can be re-wrapped
  React.useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    unwrapAnchors(root);
    wrapAnchors(root, resolveAnchors(root, comments));
    for (const mark of root.querySelectorAll<HTMLElement>(MARK_SELECTOR)) {
      mark.tabIndex = 0;
      mark.setAttribute("role", "button");
      mark.setAttribute("aria-label", label);
      if (mark.dataset.commentResolved === "true") mark.classList.add("comment-anchor-resolved");
    }

    const open = (target: EventTarget | null) => {
      const mark = target instanceof Element ? target.closest<HTMLElement>(MARK_SELECTOR) : null;
      if (!mark || !root.contains(mark)) return;
      const ids = mark.dataset.commentAnchor?.split(" ") ?? [];
      // Where threads overlap, an open one wins over a closed one.
      const id = ids.find((item) => !comments.find((comment) => comment.id === item)?.resolved) ?? ids[0];
      if (!id) return;
      const thread = document.getElementById(`comment-${id}`);
      // Folded closed threads have no row in the page.
      if (thread) thread.scrollIntoView({ block: "center" });
      else if (comments.find((comment) => comment.id === id)?.resolved) onOpenClosed?.(id);
    };
    const onClick = (event: MouseEvent) => open(event.target);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      if (event.target instanceof Element && event.target.matches(MARK_SELECTOR)) {
        event.preventDefault();
        open(event.target);
      }
    };
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKeyDown);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("keydown", onKeyDown);
      unwrapAnchors(root);
    };
  }, [containerRef, comments, html, label, onOpenClosed]);

  return null;
}
