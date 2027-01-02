import type * as React from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  /** Decorative tile before the title. */
  icon?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  /**
   * Keep title, meta and actions on one row from `md` up. Below `md` the title and actions share the first row and
   * the meta drops to its own row. Without it the header wraps freely (the default for every other page).
   */
  singleRow?: boolean;
  /** Let the inner header box span the full content area instead of `--page-max-width`. */
  wide?: boolean;
  className?: string;
}

/**
 * Standard page header: the divider spans the whole content area, while title,
 * subtitle and actions sit in a left-aligned box of `--page-max-width` (or full
 * width with `wide`). Header action buttons land at the right edge of that box.
 */
export function PageHeader({ title, icon, meta, actions, singleRow = false, wide = false, className }: PageHeaderProps) {
  const inner = cn("flex h-full items-center gap-x-3 gap-y-1.5 px-5", wide ? "w-full" : "w-full max-w-page");
  return (
    <div data-slot="page-header" className={cn("flex h-14 items-center border-b border-border", className)}>
      {singleRow ? (
        <div className={cn(inner, "flex-wrap md:flex-nowrap")}>
          <div className="order-1 flex min-w-40 flex-1 items-center gap-3 md:min-w-0 md:flex-initial">
            {icon ? <span className="shrink-0">{icon}</span> : null}
            <h1 className="min-w-0 text-2xl font-semibold break-words md:truncate" title={title}>
              {title}
            </h1>
          </div>
          {meta ? <div className="order-3 w-full min-w-0 text-muted-foreground md:order-2 md:w-auto md:flex-1">{meta}</div> : null}
          {actions ? (
            <div className="order-2 flex max-w-full shrink-0 flex-wrap items-center gap-2 md:order-3 md:ml-auto md:flex-nowrap">
              {actions}
            </div>
          ) : null}
        </div>
      ) : (
        <div className={cn(inner, "flex-wrap items-center justify-between gap-3")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {icon ? <span className="self-center">{icon}</span> : null}
            <h1 className="text-2xl font-semibold">{title}</h1>
            {meta ? <div className="text-sm text-muted-foreground">{meta}</div> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      )}
    </div>
  );
}

/** Left-aligned page content box, `--page-max-width` wide (or full width with `wide`). */
export function PageBody({ children, wide = false, className }: { children: React.ReactNode; wide?: boolean; className?: string }) {
  return (
    <div
      data-slot="page-body"
      className={cn(
        "flex flex-col gap-5 p-5",
        // Project pages: 640px with padding. Scrolls only when narrower, so sticky children work otherwise.
        "in-data-project-pages:[&>*]:min-w-[600px] in-data-project-pages:@max-[640px]:overflow-x-auto",
        wide ? "w-full" : "w-full max-w-page",
        className,
      )}
    >
      {children}
    </div>
  );
}
