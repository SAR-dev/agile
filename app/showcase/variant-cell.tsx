import type * as React from "react";

/** One example with its caption underneath (e.g. `invalid`, `disabled`). */
export function Cell({ caption, children, className }: { caption: string; children: React.ReactNode; className?: string }) {
  return (
    <figure className={`m-0 grid min-w-0 gap-1.5 ${className ?? ""}`}>
      <div className="flex min-h-8 min-w-0 items-center">{children}</div>
      <figcaption translate="no" className="font-mono text-[11px] text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}
