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
  className?: string;
}

/** Standard page header: title (22px), muted meta on the same baseline, actions right. */
export function PageHeader({ title, icon, meta, actions, singleRow = false, className }: PageHeaderProps) {
  if (singleRow) {
    return (
      <div
        data-slot="page-header"
        className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border pb-3 md:flex-nowrap", className)}
      >
        <div className="order-1 flex min-w-40 flex-1 items-center gap-3 md:min-w-0 md:flex-none">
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
    );
  }
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3", className)}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {icon ? <span className="self-center">{icon}</span> : null}
        <h1 className="text-2xl font-semibold">{title}</h1>
        {meta ? <div className="text-sm text-muted-foreground">{meta}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
