"use client";

import { ChevronRight } from "lucide-react";
import * as React from "react";

/**
 * A collapsible group of meeting fields. The fields stay in the document while closed, so they are
 * still submitted and validated; an invalid one opens its group so the browser can point at it.
 */
export function MeetingFormSection({
  title,
  summary,
  defaultOpen,
  children,
}: {
  title: string;
  /** The current values, shown beside the title. */
  summary: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <details
      data-slot="meeting-form-section"
      className="group rounded-lg border border-border bg-card"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onInvalidCapture={(event) => {
        // Opened on the element too: the browser focuses the field before React would render.
        event.currentTarget.open = true;
        setOpen(true);
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg p-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 shrink-0 text-muted-foreground group-open:rotate-90" aria-hidden="true" />
        {title}
        <span className="min-w-0 flex-1 truncate text-right text-xs font-normal text-muted-foreground">{summary}</span>
      </summary>
      <div className="grid gap-3 border-t border-border p-3 @lg:grid-cols-2">{children}</div>
    </details>
  );
}
