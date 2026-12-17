"use client";

import { useLocale, useTranslations } from "next-intl";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/format/date";
import type { CreatedResolvedPoint } from "@/lib/reports/analytics";

const SAMPLE: CreatedResolvedPoint[] = [
  { week: "2026-11-30", created: 6, resolved: 4, open: 18 },
  { week: "2026-12-07", created: 5, resolved: 7, open: 16 },
  { week: "2026-12-14", created: 8, resolved: 5, open: 19 },
];

/** Created vs resolved per week (bars) with the running open total (line). */
function CreatedResolvedChart({ points = SAMPLE }: { points?: CreatedResolvedPoint[] }) {
  const t = useTranslations("reports");
  const locale = useLocale();
  if (points.length === 0) return <EmptyState title={t("createdResolvedEmpty")} />;
  const rows = points.map((point) => ({ ...point, label: formatDate(point.week, locale) }));
  const summary = rows.map((row) => `${row.label}: +${row.created} −${row.resolved} = ${row.open}`).join("; ");
  return (
    <div data-slot="created-resolved-chart" role="img" aria-label={summary} className="w-full">
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            minTickGap={16}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <YAxis
            yAxisId="count"
            axisLine={false}
            tickLine={false}
            width={40}
            allowDecimals={false}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
          />
          <YAxis
            yAxisId="open"
            orientation="right"
            axisLine={false}
            tickLine={false}
            width={36}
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
          <Bar
            yAxisId="count"
            dataKey="created"
            name={t("createdLabel")}
            fill="var(--status-todo-bar)"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            yAxisId="count"
            dataKey="resolved"
            name={t("resolvedLabel")}
            fill="var(--status-done-bar)"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Line
            yAxisId="open"
            type="stepAfter"
            dataKey="open"
            name={t("openLabel")}
            stroke="var(--primary)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-status-todo-bar" />
          {t("createdLabel")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-status-done-bar" />
          {t("resolvedLabel")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 bg-primary" />
          {t("openLabel")}
        </span>
      </div>
    </div>
  );
}

export { CreatedResolvedChart };
