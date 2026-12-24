"use client";

import { useTranslations } from "next-intl";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FlowPoint } from "@/lib/reports/cumulative-flow";
import { cn } from "@/lib/utils";

export type { FlowPoint };

type CumulativeFlowChartProps = {
  data?: FlowPoint[];
  className?: string;
};

const SAMPLE: FlowPoint[] = [
  { day: "Dec 3", todo: 12, doing: 3, done: 4 },
  { day: "Dec 4", todo: 13, doing: 3, done: 5 },
  { day: "Dec 5", todo: 12, doing: 4, done: 6 },
  { day: "Dec 6", todo: 11, doing: 5, done: 7 },
  { day: "Dec 9", todo: 10, doing: 4, done: 9 },
  { day: "Dec 10", todo: 10, doing: 3, done: 10 },
];

const SERIES = [
  { key: "todo", labelKey: "flowTodo", color: "var(--status-todo-bar)" },
  { key: "doing", labelKey: "flowDoing", color: "var(--status-progress-bar)" },
  { key: "done", labelKey: "flowDone", color: "var(--status-done-bar)" },
] as const;

/** Tickets per status category over time, stacked. Colors come from CSS variables so the chart follows the tokens. */
function CumulativeFlowChart({ data = SAMPLE, className }: CumulativeFlowChartProps) {
  const t = useTranslations("sprints");
  const last = data.at(-1);
  const summary = last
    ? `${last.day}: ${t("flowTodo")} ${last.todo} · ${t("flowDoing")} ${last.doing} · ${t("flowDone")} ${last.done}`
    : t("flowTodo");
  return (
    <div data-slot="cumulative-flow-chart" role="img" aria-label={summary} className={cn("w-full", className)}>
      <ResponsiveContainer width="100%" height={200}>
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }} stackOffset="none">
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="day" minTickGap={24} axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={40}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              color: "var(--foreground)",
              fontSize: 12,
            }}
            labelStyle={{ color: "var(--foreground)", fontWeight: 600 }}
          />
          {SERIES.map((series) => (
            <Area
              key={series.key}
              type="stepAfter"
              dataKey={series.key}
              name={t(series.labelKey)}
              stackId="1"
              stroke={series.color}
              fill={series.color}
              fillOpacity={0.75}
              dot={false}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
      <div className="mt-1 flex items-center gap-4 text-xs text-muted-foreground">
        {SERIES.map((series) => (
          <span key={series.key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4" style={{ backgroundColor: series.color }} /> {t(series.labelKey)}
          </span>
        ))}
      </div>
    </div>
  );
}

export type { CumulativeFlowChartProps };
export { CumulativeFlowChart };
