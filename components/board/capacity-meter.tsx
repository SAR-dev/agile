import { Gauge } from "lucide-react";
import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";
import { capacityState } from "@/lib/capacity";
import { cn } from "@/lib/utils";

type CapacityMeterProps = {
  committed: number;
  velocity: number;
  className?: string;
};

/** Committed points vs. recent velocity average, with an over-capacity state (Wave 0). */
function CapacityMeter({ committed, velocity, className }: CapacityMeterProps) {
  const t = useTranslations("sharedUi.capacity");
  const state = capacityState(committed, velocity);
  return (
    <div data-slot="capacity-meter" className={cn("flex flex-col gap-1.5 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex items-center gap-2">
        <Gauge className="size-4 text-muted-foreground" aria-hidden="true" />
        <span className="text-sm font-semibold">{t("title")}</span>
        <div className="flex-1" />
        {state.over ? <Lozenge tone="danger">{t("overCapacity")}</Lozenge> : null}
      </div>
      <Progress
        value={state.hasVelocity ? committed : 0}
        max={Math.max(velocity, committed, 1)}
        aria-label={t("title")}
        indicatorClassName={state.over ? "bg-destructive" : undefined}
      />
      <p className="text-xs text-muted-foreground">
        {t("committed", { committed })}
        <span aria-hidden="true"> · </span>
        {state.hasVelocity ? t("average", { velocity }) : t("noVelocity")}
      </p>
    </div>
  );
}

export type { CapacityMeterProps };
export { CapacityMeter };
