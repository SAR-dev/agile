"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

/** Chart colors are CSS variables from globals.css, never raw hex. */
export const CHART_COLORS = {
  primary: "var(--primary)",
  progress: "var(--status-progress-bar)",
  done: "var(--status-done-bar)",
  todo: "var(--status-todo-bar)",
  high: "var(--priority-high)",
  medium: "var(--priority-medium)",
} as const;

const axisStyle = { fill: "var(--muted-foreground)", fontSize: 11 };
const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--foreground)",
  fontSize: 12,
};

interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

interface ChartProps {
  data: Record<string, string | number>[];
  series: ChartSeries[];
  xKey?: string;
  height?: number;
  className?: string;
}

function LineChartCard({ data, series, xKey = "name", height = 180, className }: ChartProps) {
  return (
    <div data-slot="chart" className={cn("w-full", className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey={xKey} tick={axisStyle} tickLine={false} axisLine={false} />
          <YAxis tick={axisStyle} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          {series.map((item) => (
            <Line
              key={item.key}
              name={item.label}
              type="monotone"
              dataKey={item.key}
              stroke={item.color}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 3 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function BarChartCard({ data, series, xKey = "name", height = 180, className }: ChartProps) {
  return (
    <div data-slot="chart" className={cn("w-full", className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey={xKey} tick={axisStyle} tickLine={false} axisLine={false} />
          <YAxis tick={axisStyle} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--accent)" }} />
          {series.map((item) => (
            <Bar key={item.key} name={item.label} dataKey={item.key} fill={item.color} radius={[4, 4, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export { BarChartCard, LineChartCard };
