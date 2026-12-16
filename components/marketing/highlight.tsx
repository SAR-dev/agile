import type * as React from "react";

/**
 * Rich-text tags for landing copy. Wrap a key phrase in <mark>…</mark> inside a message string and render the
 * string with t.rich(key, RICH). Use it sparingly (a phrase or two per sentence) and never in headings.
 */
export const RICH = {
  mark: (chunks: React.ReactNode) => (
    <mark className="rounded-sm bg-highlight px-1 py-0.5 text-foreground box-decoration-clone">{chunks}</mark>
  ),
};
