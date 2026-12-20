"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type CollapsedComposerProps = {
  /** The one-line prompt, for example "Add a comment...". */
  placeholder: string;
  /** True while the real composer holds no text and no files; only then may it collapse again. */
  isEmpty: boolean;
  /** The real composer. Mounted only while expanded. */
  children: React.ReactNode;
  className?: string;
};

const FOCUSABLE = '[contenteditable="true"], textarea, input:not([type="file"]):not([type="hidden"])';

/**
 * A one-line field that expands to the real composer on focus or tap, moves focus into it, and
 * collapses again when it is empty and focus leaves. Content that exists is never collapsed away.
 */
function CollapsedComposer({ placeholder, isEmpty, children, className }: CollapsedComposerProps) {
  const [expanded, setExpanded] = React.useState(false);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const emptyRef = React.useRef(isEmpty);
  emptyRef.current = isEmpty;

  React.useEffect(() => {
    if (!expanded) return;
    const frame = requestAnimationFrame(() => bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [expanded]);

  if (!expanded) {
    return (
      <button
        type="button"
        data-slot="collapsed-composer"
        aria-label={placeholder}
        onFocus={() => setExpanded(true)}
        onClick={() => setExpanded(true)}
        className={cn(
          "flex h-8 w-full items-center rounded-lg border border-border bg-card px-3 text-left text-sm text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:h-11",
          className,
        )}
      >
        {placeholder}
      </button>
    );
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: focus-out handler only; the controls inside are real controls
    <div
      ref={bodyRef}
      data-slot="collapsed-composer"
      data-expanded=""
      className={className}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        // Wait a tick: a click on a toolbar button blurs first and may fill the composer.
        setTimeout(() => {
          if (emptyRef.current && !event.currentTarget.contains(document.activeElement)) setExpanded(false);
        }, 0);
      }}
    >
      {children}
    </div>
  );
}

export type { CollapsedComposerProps };
export { CollapsedComposer };
