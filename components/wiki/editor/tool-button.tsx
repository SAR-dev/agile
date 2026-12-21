"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";

/** Icon-only toolbar button: 32px on touch widths, 28px from md up, labelled for assistive tech and tooltip. */
export function ToolButton({
  label,
  active,
  className,
  children,
  ...props
}: { label: string; active?: boolean; children: React.ReactNode } & Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "title"
> & { title?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      data-active={active || undefined}
      className={cn(
        "flex size-8 shrink-0 md:size-7 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-50",
        active && "bg-primary-subtle font-semibold text-primary-strong [&_svg]:[stroke-width:2.5]",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function ToolSeparator() {
  return <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />;
}
