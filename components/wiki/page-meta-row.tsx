import type { LucideIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/lib/utils";

type PageMetaRowProps = {
  /** Id of the heading, so the section can be labelled by it. */
  id?: string;
  icon: LucideIcon;
  title: string;
  /** Count shown beside the title. */
  count?: number;
  /** What sits beside the title: chips, a short empty message, or both. It wraps, never truncates. */
  summary?: React.ReactNode;
  /** The row's one action (Add, Add attachment). Always at the end of the row. */
  action?: React.ReactNode;
  /** A list that belongs under the title once there is something to show. */
  children?: React.ReactNode;
  className?: string;
};

/**
 * One row of a page's details (labels, related issues, linked-from, attachments).
 * Every row has the same title column and action position, so the block reads as one list
 * instead of four unrelated lines, and nothing is cut off on narrow screens.
 */
export function PageMetaRow({ id, icon: Icon, title, count, summary, action, children, className }: PageMetaRowProps) {
  return (
    <section aria-labelledby={id} className={cn("py-3", className)}>
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 id={id} className="flex w-36 shrink-0 items-center gap-2 text-sm font-medium">
          <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
          {title}
          {count !== undefined ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span> : null}
        </h2>
        {summary ? (
          <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-2 text-sm text-muted-foreground">{summary}</div>
        ) : null}
        {action ? <div className="ml-auto flex shrink-0 items-center">{action}</div> : null}
      </div>
      {children ? <div className="mt-2">{children}</div> : null}
    </section>
  );
}
