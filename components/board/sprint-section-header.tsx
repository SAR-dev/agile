"use client";

import { CalendarDays, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusLozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

type SprintSectionHeaderProps = {
  name: string;
  startDate: string;
  endDate: string;
  goal?: string | null;
  ticketCount?: number;
  points?: number;
  active?: boolean;
  onStartSprint?: () => void;
  /** True while this section's start request is in flight. */
  startDisabled?: boolean;
  className?: string;
};

/** Sprint heading: name, date range, goal, totals and the Start sprint action. */
function SprintSectionHeader({
  name,
  startDate,
  endDate,
  goal,
  ticketCount,
  points,
  active,
  onStartSprint,
  startDisabled,
  className,
}: SprintSectionHeaderProps) {
  const t = useTranslations("board");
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
        {t("ticketCount", { count: ticketCount ?? 0 })} · {t("points", { count: points ?? 0 })}
      </span>
      <div className="flex-1" />
      {active ? (
        <StatusLozenge category="doing" />
      ) : onStartSprint ? (
        <Button size="sm" disabled={startDisabled} aria-busy={startDisabled || undefined} onClick={onStartSprint}>
          <Play className="size-4" /> {t("startSprint")}
        </Button>
      ) : null}
    </div>
  );
}

export type { SprintSectionHeaderProps };
export { SprintSectionHeader };
