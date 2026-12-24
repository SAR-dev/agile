"use client";

import { useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

export type VelocityChartPoint = { name: string; points: number; tickets: number };

type VelocityChartProps = {
  data?: VelocityChartPoint[];
  className?: string;
};

const SAMPLE: VelocityChartPoint[] = [
  { name: "Sprint 1", points: 18, tickets: 6 },
  { name: "Sprint 2", points: 24, tickets: 8 },
  { name: "Sprint 3", points: 21, tickets: 7 },
  { name: "Sprint 4", points: 27, tickets: 9 },
];

/** Completed points per finished sprint. Colors come from CSS variables so the chart follows the tokens. */
function VelocityChart({ data = SAMPLE, className }: VelocityChartProps) {
  const t = useTranslations("sprints");
  const summary = `${t("velocityTitle")}: ${data.map((point) => `${point.name}: ${t("velocityPoints", { points: point.points, tickets: point.tickets })}`).join("; ")}`;
  return (
    <div data-slot="velocity-chart" role="img" aria-label={summary} className={cn("w-full", className)}>
      <ResponsiveContainer width="100%" height={180}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="name"
            minTickGap={12}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            tickFormatter={(value: string) => (value.length > 22 ? `${value.slice(0, 21)}…` : value)}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={40}
            allowDecimals={false}
            domain={[0, "dataMax + 2"]}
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
            labelStyle={{ color: "var(--foreground)", fontWeight: 600 }}
            formatter={(value, _name, item) => [
              t("velocityPoints", { points: Number(value ?? 0), tickets: Number(item?.payload?.tickets ?? 0) }),
              t("velocityTitle"),
            ]}
          />
          <Bar dataKey="points" name={t("velocityTitle")} fill="var(--primary)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export type { VelocityChartProps };
export { VelocityChart };
