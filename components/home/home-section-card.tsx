import type * as React from "react";
import { cn } from "@/lib/utils";

export type HomeSectionCardProps = {
  title: string;
  /** Short context next to the title, e.g. "Sprint 14". */
  meta?: string;
  /** Right-aligned header controls. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
};

/** Bordered card with a compact header used by the Home page sections. */
function HomeSectionCard({ title, meta, actions, children, className }: HomeSectionCardProps) {
  return (
    <section data-slot="home-section-card" className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}>
      <header className="flex h-10 items-center justify-between gap-2 border-b border-border px-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h3 className="truncate text-base font-semibold">{title}</h3>
          {meta ? <span className="truncate text-xs text-muted-foreground">{meta}</span> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

export { HomeSectionCard };
