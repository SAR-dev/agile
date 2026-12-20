"use client";

import * as React from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type CountPopoverProps = {
  /** The visible summary, already translated: "3 watching", "5 entries". */
  label: string;
  /** What the full list is, for assistive tech: "Watchers". */
  ariaLabel?: string;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  className?: string;
  contentClassName?: string;
};

/** A count that reads as plain text but is a button: it opens a popover with the full list (people lists, mainly). */
function CountPopover({
  label,
  ariaLabel,
  children,
  open,
  onOpenChange,
  disabled,
  align = "start",
  className,
  contentClassName,
}: CountPopoverProps) {
  const [innerOpen, setInnerOpen] = React.useState(false);
  const controlled = open !== undefined;
  const isOpen = controlled ? open : innerOpen;
  const setOpen = (next: boolean) => {
    if (!controlled) setInnerOpen(next);
    onOpenChange?.(next);
  };
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="count-popover-trigger"
          disabled={disabled}
          aria-label={ariaLabel ? `${label}, ${ariaLabel}` : undefined}
          className={cn(
            "-mx-1.5 inline-flex min-h-7 items-center rounded-md px-1.5 text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50 pointer-coarse:min-h-11",
            className,
          )}
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className={cn("w-72", contentClassName)}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

export type { CountPopoverProps };
export { CountPopover };
