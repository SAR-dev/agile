import type * as React from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  /** Decorative tile before the title. */
  icon?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

/** Standard page header: title (22px), muted meta on the same baseline, actions right. */
export function PageHeader({ title, icon, meta, actions, className }: PageHeaderProps) {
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
