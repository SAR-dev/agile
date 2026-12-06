"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

export type BurndownPoint = { day: string; ideal: number; actual: number | null };

type BurndownChartProps = {
  data?: BurndownPoint[];
  className?: string;
};

const SAMPLE: BurndownPoint[] = [
  { day: "Mon", ideal: 42, actual: 42 },
  { day: "Tue", ideal: 36, actual: 40 },
  { day: "Wed", ideal: 30, actual: 34 },
  { day: "Thu", ideal: 24, actual: 25 },
  { day: "Fri", ideal: 18, actual: 22 },
  { day: "Mon", ideal: 12, actual: 14 },
  { day: "Tue", ideal: 6, actual: 9 },
  { day: "Wed", ideal: 0, actual: null },
];

/** Ideal vs remaining work. Colors come from CSS variables so the chart follows the tokens. */
function BurndownChart({ data = SAMPLE, className }: BurndownChartProps) {
  return (
    <div data-slot="burndown-chart" className={cn("w-full", className)}>
      <ResponsiveContainer width="100%" height={180}>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
          <YAxis axisLine={false} tickLine={false} width={40} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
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
          <Line
            type="monotone"
            dataKey="ideal"
            name="Ideal"
            stroke="var(--status-todo-bar)"
            strokeDasharray="4 4"
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="actual"
            name="Actual"
            stroke="var(--primary)"
            strokeWidth={2}
            dot={{ r: 2, fill: "var(--primary)" }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
      <div className="mt-1 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 bg-primary" /> Actual
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 bg-status-todo-bar" /> Ideal
        </span>
      </div>
    </div>
  );
}

export type { BurndownChartProps };
export { BurndownChart };
