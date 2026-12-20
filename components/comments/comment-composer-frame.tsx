import type * as React from "react";
import { cn } from "@/lib/utils";

/** The one composer look: a light field, no card, no shadow. The only bordered-looking element near comments, because it is an input. */
export const COMPOSER_FRAME =
  "flex flex-col gap-2 rounded-lg border border-transparent bg-muted/40 transition-colors focus-within:border-border focus-within:bg-muted/60";

/** Borderless textarea/input for use inside the frame. */
export const COMPOSER_PLAIN_FIELD = "border-0 bg-transparent px-1 py-0.5 shadow-none focus-visible:border-0 focus-visible:ring-0";

export function CommentComposerFrame({ compact, className, ...props }: React.ComponentProps<"div"> & { compact?: boolean }) {
  return <div data-slot="comment-composer" className={cn(COMPOSER_FRAME, compact ? "p-1.5" : "p-2", className)} {...props} />;
}
