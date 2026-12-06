"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type UsageDay = {
  day: string;
  requests: number;
  tokens: number;
  /** Average response time in milliseconds. */
  latencyMs: number;
};

const SAMPLE_USAGE: readonly UsageDay[] = [
  { day: "Nov 30", requests: 86, tokens: 12_400, latencyMs: 910 },
  { day: "Dec 1", requests: 128, tokens: 18_600, latencyMs: 840 },
  { day: "Dec 2", requests: 104, tokens: 15_200, latencyMs: 870 },
  { day: "Dec 3", requests: 162, tokens: 23_100, latencyMs: 760 },
  { day: "Dec 4", requests: 141, tokens: 20_400, latencyMs: 800 },
  { day: "Dec 5", requests: 97, tokens: 14_100, latencyMs: 890 },
  { day: "Dec 6", requests: 73, tokens: 10_800, latencyMs: 930 },
];

const TICK_STYLE = { fill: "var(--color-muted-foreground)", fontSize: 11 };
const TOOLTIP_STYLE = {
  contentStyle: {
    background: "var(--color-popover)",
    border: "1px solid var(--color-border)",
    borderRadius: 8,
    fontSize: 13,
    color: "var(--color-foreground)",
  },
  labelStyle: { color: "var(--color-foreground)", fontWeight: 600 },
  itemStyle: { color: "var(--color-foreground)" },
  cursor: { fill: "var(--color-accent)" },
};

/** Daily AI usage: compact bar chart plus the underlying numbers. Chart colors are CSS variables. */
export function AiUsageTable({ usage = SAMPLE_USAGE }: { usage?: readonly UsageDay[] }) {
  const totalRequests = usage.reduce((sum, row) => sum + row.requests, 0);

  return (
    <div data-slot="ai-usage-table" className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">AI usage</h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          Last {usage.length} days · {totalRequests.toLocaleString()} requests
        </span>
      </div>
      <div className="h-40 w-full" role="img" aria-label="Bar chart of AI requests per day">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...usage]} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" />
            <XAxis dataKey="day" tick={TICK_STYLE} tickLine={false} axisLine={{ stroke: "var(--color-border)" }} />
            <YAxis tick={TICK_STYLE} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip {...TOOLTIP_STYLE} />
            <Bar dataKey="requests" name="Requests" fill="var(--color-primary)" radius={[3, 3, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>DAY</TableHead>
              <TableHead className="text-right">REQUESTS</TableHead>
              <TableHead className="text-right">TOKENS</TableHead>
              <TableHead className="text-right">AVG LATENCY</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {usage.map((row) => (
              <TableRow key={row.day}>
                <TableCell className="font-medium">{row.day}</TableCell>
                <TableCell className="text-right tabular-nums">{row.requests.toLocaleString()}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{row.tokens.toLocaleString()}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{row.latencyMs} ms</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
