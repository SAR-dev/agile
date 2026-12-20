import type * as React from "react";
import { cn } from "@/lib/utils";

/** The one composer look: a light field, no card, no shadow. The only bordered-looking element near comments, because it is an input. */
export const COMPOSER_FRAME =
  "flex flex-col gap-2 rounded-lg border border-transparent bg-muted/40 transition-colors focus-within:border-border focus-within:bg-muted/60 focus-within:ring-2 focus-within:ring-ring/15";

/** Borderless textarea/input for use inside the frame. */
export const COMPOSER_PLAIN_FIELD = "border-0 bg-transparent px-1 py-0.5 shadow-none focus-visible:border-0 focus-visible:ring-0";

/**
 * The composer shell. An `avatar` (the current user) puts the content in a
 * column beside it; without one the children fill the frame directly.
 */
export function CommentComposerFrame({
  compact,
  avatar,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & { compact?: boolean; avatar?: React.ReactNode }) {
  return (
    <div data-slot="comment-composer" className={cn(COMPOSER_FRAME, compact ? "p-1.5" : "p-2", className)} {...props}>
      {avatar ? (
        <div className="flex gap-2">
          <div className="shrink-0 pt-0.5">{avatar}</div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
