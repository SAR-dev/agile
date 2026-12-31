import * as React from "react";
import { cn } from "@/lib/utils";

/** The bordered input look, shared by project chat and the comment / to-do composers. */
export const COMPOSER_FRAME =
  "flex flex-col gap-2 rounded-lg border border-border bg-muted/30 transition-colors focus-within:border-border-strong focus-within:bg-muted/50 focus-within:ring-2 focus-within:ring-ring/15";

/** Comment and to-do composers: a bordered input box, with padding so the editor sits inside it. */
const COMPOSER_BOX = "p-2";

/** Borderless textarea/input for use inside the frame. */
export const COMPOSER_PLAIN_FIELD = "border-0 bg-transparent px-1 py-0.5 shadow-none focus-visible:border-0 focus-visible:ring-0";

/**
 * Tracks whether focus is anywhere inside the composer (editor, toolbar, link field, buttons).
 * Spread `focusProps` on the frame. Used to keep a resting composer to one quiet line and show
 * its action row only while it is in use. A blur that moves to another element inside the frame
 * does not count; `clearFocus` is for resets that remount the editor without a blur event.
 */
export function useFocusWithin() {
  const [focused, setFocused] = React.useState(false);
  const onFocus = React.useCallback(() => setFocused(true), []);
  const onBlur = React.useCallback((event: React.FocusEvent<HTMLElement>) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setFocused(false);
  }, []);
  const clearFocus = React.useCallback(() => setFocused(false), []);
  return { focused, focusProps: { onFocus, onBlur }, clearFocus };
}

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
      className={cn(COMPOSER_FRAME, COMPOSER_BOX, compact ? "p-1.5" : "p-2", className)}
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
