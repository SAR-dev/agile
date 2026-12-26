"use client";

import { Tooltip as TooltipPrimitive } from "radix-ui";
import type * as React from "react";

/** A short label for an icon-only control, shown on hover and keyboard focus. The child keeps its own `aria-label`. */
export function Tooltip({
  label,
  side,
  enabled = true,
  children,
}: {
  label: string;
  side?: "top" | "right" | "bottom" | "left";
  /** Off for controls whose label is already visible. */
  enabled?: boolean;
  children: React.ReactNode;
}) {
  if (!enabled) return children;
  return (
    <TooltipPrimitive.Provider delayDuration={200}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger
          asChild
          // Focus handed back by a closing panel is not a request for the tooltip.
          onFocus={(event) => {
            if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
          }}
        >
          {children}
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={6}
            className="z-50 rounded-md bg-foreground px-2 py-1 text-xs text-background shadow-md"
          >
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
