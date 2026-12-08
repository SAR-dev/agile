import type * as React from "react";
import { cn } from "@/lib/utils";

/** Empty state: one sentence plus one action (see the design-system skill). */
function EmptyState({
  title,
  action,
  icon,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border-strong py-12 text-center",
        className,
      )}
    >
      {icon ? <div className="text-muted-foreground [&_svg]:size-5">{icon}</div> : null}
      <p className="text-sm text-muted-foreground">{title}</p>
      {action}
    </div>
  );
}

export { EmptyState };
