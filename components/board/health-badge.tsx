import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

export type ProjectHealth = "on-track" | "at-risk" | "off-track";

const META: Record<ProjectHealth, { icon: typeof CircleCheck; chip: string; labelKey: "onTrack" | "atRisk" | "offTrack" }> = {
  "on-track": { icon: CircleCheck, chip: "bg-status-done-bg text-status-done-fg", labelKey: "onTrack" },
  "at-risk": { icon: TriangleAlert, chip: "bg-panel-note-bg text-panel-note-fg", labelKey: "atRisk" },
  "off-track": { icon: CircleAlert, chip: "bg-danger-subtle text-danger-strong", labelKey: "offTrack" },
};

type HealthBadgeProps = { health: ProjectHealth; className?: string };

/** On track / at risk / off track badge with an icon, never colour alone (Wave 0). */
function HealthBadge({ health, className }: HealthBadgeProps) {
  const t = useTranslations("wave0.health");
  const meta = META[health];
  const Icon = meta.icon;
  return (
    <Lozenge data-slot="health-badge" className={cn(meta.chip, className)}>
      <Icon className="size-3" aria-hidden="true" />
      {t(meta.labelKey)}
    </Lozenge>
  );
}

type StatusUpdatePostProps = {
  health: ProjectHealth;
  /** Pre-formatted date label. */
  dateLabel: string;
  narrative?: string;
  author?: string;
  className?: string;
};

/** A dated project health post card (Wave 0). */
function StatusUpdatePost({ health, dateLabel, narrative, author, className }: StatusUpdatePostProps) {
  return (
    <article data-slot="status-update-post" className={cn("flex flex-col gap-1.5 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <HealthBadge health={health} />
        <span className="text-xs text-muted-foreground">{dateLabel}</span>
        {author ? <span className="text-xs text-muted-foreground">{author}</span> : null}
      </div>
      {narrative ? <p className="text-sm break-words">{narrative}</p> : null}
    </article>
  );
}

export type { HealthBadgeProps, StatusUpdatePostProps };
export { HealthBadge, StatusUpdatePost };
