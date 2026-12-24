"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TicketKey } from "@/components/ui/ticket-meta";
import type { LongestWait, TimeInStatusRow } from "@/lib/reports/analytics";

const CATEGORY_COLOR: Record<TimeInStatusRow["category"], string> = {
  todo: "var(--status-todo-bar)",
  doing: "var(--status-progress-bar)",
  done: "var(--status-done-bar)",
};

const SAMPLE: TimeInStatusRow[] = [
  { statusKey: "todo", statusName: "To do", category: "todo", totalDays: 120, medianDays: 3.2, tickets: 24 },
  { statusKey: "in_progress", statusName: "In progress", category: "doing", totalDays: 86, medianDays: 2.8, tickets: 11 },
  { statusKey: "done", statusName: "Done", category: "done", totalDays: 40, medianDays: 12, tickets: 3 },
];

const SAMPLE_WAITS: LongestWait[] = [
  {
    key: "ENG-42",
    projectKey: "ENG",
    number: 42,
    title: "Fix login redirect loop",
    href: "#",
    statusName: "In progress",
    days: 19,
    assigneeName: "Ana Novak",
  },
  { key: "ENG-9", projectKey: "ENG", number: 9, title: "Audit cookie flags", href: "#", statusName: "To do", days: 12, assigneeName: null },
];

/** Median days per status inside the reporting window, colored by status category; totals render in the table below. */
function TimeInStatusChart({ rows = SAMPLE }: { rows?: TimeInStatusRow[] }) {
  const t = useTranslations("reports");
  const visible = rows.filter((row) => row.tickets > 0);
  if (visible.length === 0) return <EmptyState title={t("timeInStatusEmpty")} />;
  const summary = visible.map((row) => `${row.statusName}: ${t("medianDaysLabel", { days: row.medianDays ?? 0 })}`).join("; ");
  return (
    <div data-slot="time-in-status-chart" className="flex flex-col gap-3">
      <div role="img" aria-label={summary}>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={visible} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="statusName"
              minTickGap={8}
              axisLine={false}
              tickLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <YAxis axisLine={false} tickLine={false} width={40} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--foreground)",
                fontSize: 12,
              }}
              formatter={(value, _name, item) => [
                `${t("medianDaysLabel", { days: Number(value ?? 0) })} · ${t("totalDaysLabel", { days: Number(item?.payload?.totalDays ?? 0) })}`,
                item?.payload?.statusName ?? "",
              ]}
            />
            <Bar dataKey="medianDays" name={t("medianLabel")} radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {visible.map((row) => (
                <Cell key={row.statusKey} fill={CATEGORY_COLOR[row.category]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("statusColumn")}</TableHead>
            <TableHead className="text-right">{t("ticketsColumn")}</TableHead>
            <TableHead className="text-right">{t("totalColumn")}</TableHead>
            <TableHead className="text-right">{t("medianColumn")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row) => (
            <TableRow key={row.statusKey}>
              <TableCell className="font-medium">{row.statusName}</TableCell>
              <TableCell className="text-right tabular-nums">{row.tickets}</TableCell>
              <TableCell className="text-right tabular-nums">
                {row.totalDays} {t("daysUnit")}
              </TableCell>
              <TableCell className="text-right tabular-nums">{row.medianDays ?? "—"}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Open tickets spending the longest single stretch in their current status. */
function LongestWaitsList({ waits = SAMPLE_WAITS }: { waits?: LongestWait[] }) {
  const t = useTranslations("reports");
  if (waits.length === 0) return <EmptyState title={t("longestWaitsEmpty")} />;
  return (
    <ul data-slot="longest-waits" className="divide-y divide-border rounded-lg border border-border bg-card">
      {waits.map((wait) => (
        <li key={wait.key} className="flex h-9 items-center gap-2 px-3 text-sm">
          <Link href={wait.href} className="min-w-0 flex-1 truncate hover:underline">
            <TicketKey projectKey={wait.projectKey} number={wait.number} /> <span className="text-muted-foreground">{wait.title}</span>
          </Link>
          <span className="shrink-0 text-xs text-muted-foreground">{wait.statusName}</span>
          <span className="w-24 shrink-0 text-right font-mono text-xs text-muted-foreground">
            {t("ageDays", { days: Math.round(wait.days) })}
          </span>
        </li>
      ))}
    </ul>
  );
}

export { LongestWaitsList, TimeInStatusChart };
