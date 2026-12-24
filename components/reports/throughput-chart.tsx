"use client";

import { useLocale, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/format/date";
import type { ThroughputPoint } from "@/lib/reports/analytics";

const TYPE_COLORS = [
  "var(--primary)",
  "var(--status-progress-bar)",
  "var(--status-done-bar)",
  "var(--priority-high)",
  "var(--priority-medium)",
  "var(--status-todo-bar)",
] as const;

const SAMPLE_TYPES = [
  { key: "task", name: "Task" },
  { key: "bug", name: "Bug" },
  { key: "story", name: "Story" },
];
const SAMPLE_POINTS: ThroughputPoint[] = [
  { week: "2026-11-30", total: 5, byType: { task: 3, bug: 1, story: 1 } },
  { week: "2026-12-07", total: 7, byType: { task: 4, bug: 2, story: 1 } },
  { week: "2026-12-14", total: 4, byType: { task: 2, bug: 0, story: 2 } },
];

/** Tickets finished per week (first Done entry), stacked by type. */
function ThroughputChart({
  types = SAMPLE_TYPES,
  points = SAMPLE_POINTS,
}: {
  types?: { key: string; name: string }[];
  points?: ThroughputPoint[];
}) {
  const t = useTranslations("reports");
  const locale = useLocale();
  if (points.length === 0 || points.every((point) => point.total === 0)) return <EmptyState title={t("throughputEmpty")} />;
  const rows = points.map((point) => ({ week: point.week, label: formatDate(point.week, locale), ...point.byType }));
  const summary = rows.map((row) => `${row.label}: ${points[rows.indexOf(row)].total}`).join("; ");
  return (
    <div data-slot="throughput-chart" role="img" aria-label={summary} className="w-full">
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -20 }} stackOffset="none">
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            minTickGap={16}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={40}
            allowDecimals={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              color: "var(--foreground)",
              fontSize: 12,
            }}
            formatter={(value, name) => [`${value}`, name]}
          />
          {types.map((type, index) => (
            <Bar
              key={type.key}
              dataKey={type.key}
              name={type.name}
              stackId="throughput"
              fill={TYPE_COLORS[index % TYPE_COLORS.length]}
              radius={index === types.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1" aria-hidden="true">
        {types.map((type, index) => (
          <span key={type.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="size-2.5 rounded-sm" style={{ backgroundColor: TYPE_COLORS[index % TYPE_COLORS.length] }} />
            {type.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export { ThroughputChart };
