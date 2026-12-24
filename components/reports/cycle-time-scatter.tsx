"use client";

import { useTranslations } from "next-intl";
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { EmptyState } from "@/components/ui/empty-state";
import type { CycleLeadStats } from "@/lib/reports/analytics";

const SAMPLE: CycleLeadStats = {
  count: 5,
  doneWithoutDoing: 1,
  partialHistory: 0,
  cycleMedian: 3.5,
  cycleP85: 9,
  leadMedian: 12,
  leadP85: 21,
  points: [
    { key: "ENG-1", leadDays: 6, cycleDays: 2 },
    { key: "ENG-2", leadDays: 11, cycleDays: 4 },
    { key: "ENG-3", leadDays: 18, cycleDays: 9 },
    { key: "ENG-4", leadDays: 25, cycleDays: 12 },
    { key: "ENG-5", leadDays: 9, cycleDays: 3 },
  ],
};

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--foreground)",
  fontSize: 12,
} as const;

/** Lead time (x) vs cycle time (y) per completed ticket, with median and 85th-percentile cycle lines. */
function CycleTimeScatter({ stats = SAMPLE }: { stats?: CycleLeadStats }) {
  const t = useTranslations("reports");
  if (stats.points.length === 0) return <EmptyState title={t("cycleEmpty")} />;
  const summary = t("cycleSummary", {
    count: stats.count,
    cycleMedian: stats.cycleMedian ?? "—",
    cycleP85: stats.cycleP85 ?? "—",
    leadMedian: stats.leadMedian ?? "—",
    leadP85: stats.leadP85 ?? "—",
  });
  return (
    <div data-slot="cycle-time-scatter" role="img" aria-label={summary} className="w-full">
      <ResponsiveContainer width="100%" height={220}>
        <ScatterChart margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
          <CartesianGrid stroke="var(--border)" />
          <XAxis
            type="number"
            dataKey="leadDays"
            name={t("leadLabel")}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <YAxis
            type="number"
            dataKey="cycleDays"
            name={t("cycleLabel")}
            axisLine={false}
            tickLine={false}
            width={48}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <ZAxis type="number" range={[60, 60]} />
          <Tooltip
            cursor={{ strokeDasharray: "3 3" }}
            contentStyle={TOOLTIP_STYLE}
            formatter={(value, name, item) => [`${value} ${t("daysUnit")}`, item?.payload?.key ? `${name} · ${item.payload.key}` : name]}
          />
          {stats.cycleMedian !== null ? (
            <ReferenceLine
              y={stats.cycleMedian}
              stroke="var(--primary)"
              strokeDasharray="4 4"
              label={{ value: t("median"), fill: "var(--muted-foreground)", fontSize: 11 }}
            />
          ) : null}
          {stats.cycleP85 !== null ? (
            <ReferenceLine
              y={stats.cycleP85}
              stroke="var(--priority-high)"
              strokeDasharray="4 4"
              label={{ value: "85%", fill: "var(--muted-foreground)", fontSize: 11 }}
            />
          ) : null}
          <Scatter data={stats.points} fill="var(--primary)" isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
      <p className="mt-1 text-xs text-muted-foreground">{summary}</p>
    </div>
  );
}

export { CycleTimeScatter };
