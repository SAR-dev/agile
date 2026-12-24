import type * as React from "react";

/**
 * Rich-text tags for landing copy. `<mark>` in a message renders as plain text: the page emphasises with
 * type size, the accent colour on actions and space, not with highlighter.
 */
export const RICH = {
  mark: (chunks: React.ReactNode) => <>{chunks}</>,
};
