import { Target } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BurndownChart } from "@/components/board/lazy-charts";
import { Progress } from "@/components/ui/progress";
import { StatTile } from "@/components/ui/stat-tile";
import { formatDate } from "@/lib/format/date";
import type { ActiveSprintView, BurndownPoint } from "@/lib/sprints/types";
import { daysUntil } from "@/lib/time";

/**
 * The Overview's sprint section: goal, days left, committed vs completed vs velocity,
 * and the burndown. `sprintBurndown` already returns null actuals for days after today,
 * so the same chart works for a running sprint.
 */
export async function SprintCard({
  sprint,
  burndown,
  velocity,
  locale,
}: {
  sprint: ActiveSprintView;
  burndown: BurndownPoint[];
  velocity: number;
  locale: string;
}) {
  const t = await getTranslations("overview");
  const days = daysUntil(sprint.endDate);
  const range =
    sprint.startDate && sprint.endDate
      ? t("sprintRange", { start: formatDate(sprint.startDate, locale), end: formatDate(sprint.endDate, locale) })
      : sprint.endDate
        ? t("sprintEnds", { date: formatDate(sprint.endDate, locale) })
        : "";

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 lg:col-span-2">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <Target aria-hidden="true" className="size-4 shrink-0 self-center text-primary" />
          <h2 className="truncate text-lg font-semibold">{sprint.name}</h2>
          {range ? <span className="truncate text-xs text-muted-foreground">{range}</span> : null}
        </div>
        {days !== null ? (
          <span className="text-xs text-muted-foreground">{days >= 0 ? t("daysLeft", { count: days }) : t("sprintEnded")}</span>
        ) : null}
      </header>
      {sprint.goal ? <p className="text-sm text-muted-foreground">{sprint.goal}</p> : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label={t("committed")} value={sprint.totalPoints} />
        <StatTile label={t("completed")} value={sprint.completedPoints} />
        <StatTile label={t("velocity")} value={velocity} hint={t("velocityHint")} />
        <StatTile label={t("remainingTickets")} value={sprint.incompleteCount} />
      </div>
      <Progress value={sprint.completedPoints} max={Math.max(sprint.totalPoints, 1)} aria-label={t("sprintProgress")} />
      {burndown.length ? <BurndownChart data={burndown} className="h-48" /> : null}
    </section>
  );
}
