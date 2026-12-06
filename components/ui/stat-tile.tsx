import type * as React from "react";
import { cn } from "@/lib/utils";

interface StatTileProps extends React.ComponentProps<"div"> {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
}

function StatTile({ label, value, hint, icon, className, ...props }: StatTileProps) {
  return (
    <div data-slot="stat-tile" className={cn("flex flex-col gap-1 rounded-lg border border-border bg-card p-3", className)} {...props}>
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
        <span>{label}</span>
        {icon ? <span className="text-muted-foreground [&_svg]:size-4">{icon}</span> : null}
      </div>
      <div className="text-xl font-semibold text-foreground">{value}</div>
      {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export { StatTile };
