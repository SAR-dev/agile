"use client";

import { CalendarDays, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusLozenge } from "@/components/ui/lozenge";
import { pluralize } from "@/lib/format/plural";
import { cn } from "@/lib/utils";

type SprintSectionHeaderProps = {
  name: string;
  startDate: string;
  endDate: string;
  goal?: string | null;
  issueCount?: number;
  points?: number;
  active?: boolean;
  onStartSprint?: () => void;
  className?: string;
};

/** Sprint heading: name, date range, goal, totals and the Start sprint action. */
function SprintSectionHeader({
  name,
  startDate,
  endDate,
  goal,
  issueCount,
  points,
  active,
  onStartSprint,
  className,
}: SprintSectionHeaderProps) {
  return (
    <div
      data-slot="sprint-section-header"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border pb-2", className)}
    >
      <span className="font-semibold">{name}</span>
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <CalendarDays className="size-4" />
        {startDate} – {endDate}
      </span>
      {goal ? <span className="max-w-xs truncate text-xs text-muted-foreground">{goal}</span> : null}
      <span className="text-xs text-muted-foreground">
        {pluralize(issueCount ?? 0, "issue")} · {points ?? 0} pts
      </span>
      <div className="flex-1" />
      {active ? (
        <StatusLozenge status="in_progress" />
      ) : (
        <Button size="sm" onClick={onStartSprint}>
          <Play className="size-4" /> Start sprint
        </Button>
      )}
    </div>
  );
}

export type { SprintSectionHeaderProps };
export { SprintSectionHeader };
