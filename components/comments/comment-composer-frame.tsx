import * as React from "react";
import { cn } from "@/lib/utils";

/** The one composer look: a light field with a resting border, no card, no shadow. The only bordered element near comments, because it is an input. */
export const COMPOSER_FRAME =
  "flex flex-col gap-2 rounded-lg border border-border bg-muted/30 transition-colors focus-within:border-border-strong focus-within:bg-muted/50 focus-within:ring-2 focus-within:ring-ring/15";

/** Borderless textarea/input for use inside the frame. */
export const COMPOSER_PLAIN_FIELD = "border-0 bg-transparent px-1 py-0.5 shadow-none focus-visible:border-0 focus-visible:ring-0";

/**
 * The composer shell. Clicking its padding (not a control) focuses the editor,
 * so the whole field reads as one tappable input.
 */
export function CommentComposerFrame({
  compact,
  className,
  children,
  onClick,
  ...props
}: React.ComponentProps<"div"> & { compact?: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: clicking the padding only focuses the editor, which is already keyboard reachable
    <div
      ref={ref}
      data-slot="comment-composer"
      className={cn(COMPOSER_FRAME, compact ? "p-1.5" : "p-2", className)}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        // Only the frame's own empty space: controls and the editor handle themselves.
        if (event.target !== event.currentTarget) return;
        ref.current?.querySelector<HTMLElement>("[contenteditable='true']")?.focus();
      }}
      {...props}
    >
      {children}
    </div>
  );
}
