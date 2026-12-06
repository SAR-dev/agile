import { Lozenge } from "@/components/ui/lozenge";
import { Progress } from "@/components/ui/progress";

/** Monthly AI credit budget with a status lozenge and threshold-colored progress bar. */
export function BudgetMeter({
  used = 680,
  limit = 1000,
  label = "Monthly AI budget",
  period = "Resets in 12 days",
}: {
  used?: number;
  limit?: number;
  label?: string;
  period?: string;
}) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone: "done" | "progress" | "danger" = percent >= 90 ? "danger" : percent >= 70 ? "progress" : "done";
  const status = percent >= 100 ? "Over budget" : percent >= 90 ? "Near limit" : "On track";
  const indicator = percent >= 90 ? "bg-destructive" : percent >= 70 ? "bg-priority-medium" : "bg-primary";

  return (
    <div data-slot="budget-meter" className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{label}</h3>
        <Lozenge tone={tone}>{status}</Lozenge>
      </div>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium tabular-nums">
          {used.toLocaleString()} / {limit.toLocaleString()} credits
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">{percent}%</span>
      </div>
      <Progress value={used} max={limit} indicatorClassName={indicator} aria-label={`${percent} percent of AI budget used`} />
      <p className="mt-2 text-xs text-muted-foreground">{period}</p>
    </div>
  );
}
