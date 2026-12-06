import { CalendarDays } from "lucide-react";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

export type ActiveSprintMiniCardProps = {
  name: string;
  daysLeft: number;
  completed: number;
  total: number;
  className?: string;
};

/** Compact progress snapshot for the active sprint on the Home page. */
function ActiveSprintMiniCard({ name, daysLeft, completed, total, className }: ActiveSprintMiniCardProps) {
  const percent = total > 0 ? Math.min(100, Math.max(0, Math.round((completed / total) * 100))) : 0;
  return (
    <article
      data-slot="active-sprint-mini-card"
      className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-3", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{name}</span>
          <Lozenge tone="progress">Active</Lozenge>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <CalendarDays className="size-4" aria-hidden="true" />
          {daysLeft} {daysLeft === 1 ? "day" : "days"} left
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`${name} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
      >
        <div className="h-full rounded-full bg-status-progress-bar" style={{ width: `${percent}%` }} />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {completed} of {total} issues done
        </span>
        <span className="font-mono">{percent}%</span>
      </div>
    </article>
  );
}

export { ActiveSprintMiniCard };
