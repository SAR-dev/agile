import { CalendarDays } from "lucide-react";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("home");
  const te = useTranslations("enums");
  const percent = total > 0 ? Math.min(100, Math.max(0, Math.round((completed / total) * 100))) : 0;
  return (
    <article
      data-slot="active-sprint-mini-card"
      className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-3", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{name}</span>
          <Lozenge tone="progress">{te("sprintState.active")}</Lozenge>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <CalendarDays className="size-4" aria-hidden="true" />
          {t("daysLeft", { days: daysLeft })}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t("sprintProgressAria", { name })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1.5 w-full overflow-hidden rounded-full bg-secondary"
      >
        <div className="h-full rounded-full bg-status-progress-bar" style={{ width: `${percent}%` }} />
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{t("ticketsDone", { completed, total })}</span>
        <span className="font-mono">{percent}%</span>
      </div>
    </article>
  );
}

export { ActiveSprintMiniCard };
