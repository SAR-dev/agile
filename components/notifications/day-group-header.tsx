import type * as React from "react";
import { cn } from "@/lib/utils";

export type DayGroupHeaderProps = {
  /** Display label, e.g. "Today" or "Yesterday". */
  label: string;
  count?: number;
  /** Optional inline action, e.g. a "Mark all read" button. */
  action?: React.ReactNode;
  className?: string;
};

/** Hairline divider between notification day groups. */
function DayGroupHeader({ label, count, action, className }: DayGroupHeaderProps) {
  return (
    <div data-slot="day-group-header" className={cn("flex h-8 items-center justify-between gap-2 border-b border-border px-2", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
        {typeof count === "number" ? <span className="text-xs text-muted-foreground">{count}</span> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-1">{action}</div> : null}
    </div>
  );
}

export { DayGroupHeader };
