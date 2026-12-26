"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TicketKey } from "@/components/ui/ticket-meta";
import type { EstimateRow, EstimateVariance } from "@/lib/reports/analytics";

const SAMPLE: EstimateVariance = {
  rows: [
    {
      key: "ENG-42",
      projectKey: "ENG",
      number: 42,
      title: "Fix login redirect loop",
      href: "#",
      typeName: "Bug",
      estimate: 5,
      loggedHours: 7.5,
    },
    { key: "ENG-43", projectKey: "ENG", number: 43, title: "Add retry backoff", href: "#", typeName: "Task", estimate: 3, loggedHours: 2 },
  ],
  byType: [{ typeKey: "bug", typeName: "Bug", tickets: 4, withBoth: 3, avgEstimate: 4.5, avgLoggedHours: 6.2 }],
  missingEstimate: [
    {
      key: "ENG-9",
      projectKey: "ENG",
      number: 9,
      title: "Audit cookie flags",
      href: "#",
      typeName: "Task",
      estimate: null,
      loggedHours: 1.5,
    },
  ],
  missingLog: [
    { key: "ENG-10", projectKey: "ENG", number: 10, title: "Write changelog", href: "#", typeName: "Task", estimate: 2, loggedHours: 0 },
  ],
};

function estimateCell(row: EstimateRow): string {
  return row.estimate === null ? "—" : String(row.estimate);
}

/**
 * Estimates (story points) vs logged time (hours) — different units, shown side
 * by side rather than subtracted. Missing values list separately.
 */
function EstimateVarianceTable({ data = SAMPLE }: { data?: EstimateVariance }) {
  const t = useTranslations("reports");
  if (data.rows.length === 0) return <EmptyState title={t("estimateEmpty")} />;
  const missingList = (title: string, rows: EstimateRow[]) =>
    rows.length === 0 ? null : (
      <div className="flex flex-col gap-1.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {rows.map((row) => (
            <li key={row.key} className="flex h-9 items-center gap-2 px-3 text-sm">
              <Link href={row.href} className="min-w-0 flex-1 truncate hover:underline">
                <TicketKey projectKey={row.projectKey} number={row.number} /> <span className="text-muted-foreground">{row.title}</span>
              </Link>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {estimateCell(row)} pts · {row.loggedHours} h
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div data-slot="estimate-variance" className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">{t("estimateUnitsNote")}</p>
      {data.byType.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("typeColumn")}</TableHead>
              <TableHead className="text-right">{t("ticketsColumn")}</TableHead>
              <TableHead className="text-right">{t("withBothColumn")}</TableHead>
              <TableHead className="text-right">{t("avgEstimateColumn")}</TableHead>
              <TableHead className="text-right">{t("avgLoggedColumn")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.byType.map((row) => (
              <TableRow key={row.typeKey}>
                <TableCell className="font-medium">{row.typeName}</TableCell>
                <TableCell className="text-right tabular-nums">{row.tickets}</TableCell>
                <TableCell className="text-right tabular-nums">{row.withBoth}</TableCell>
                <TableCell className="text-right tabular-nums">{row.avgEstimate ?? "—"}</TableCell>
                <TableCell className="text-right tabular-nums">{row.avgLoggedHours ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("ticketColumn")}</TableHead>
            <TableHead>{t("typeColumn")}</TableHead>
            <TableHead className="text-right">{t("estimateColumn")}</TableHead>
            <TableHead className="text-right">{t("loggedColumn")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.rows.map((row) => (
            <TableRow key={row.key}>
              <TableCell>
                <Link href={row.href} className="flex min-w-0 items-center gap-2 hover:underline">
                  <TicketKey projectKey={row.projectKey} number={row.number} />
                  <span className="truncate text-muted-foreground">{row.title}</span>
                </Link>
              </TableCell>
              <TableCell>{row.typeName}</TableCell>
              <TableCell className="text-right tabular-nums">{estimateCell(row)}</TableCell>
              <TableCell className="text-right tabular-nums">{row.loggedHours}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="grid gap-4 md:grid-cols-2">
        {missingList(t("missingEstimateTitle"), data.missingEstimate)}
        {missingList(t("missingLogTitle"), data.missingLog)}
      </div>
    </div>
  );
}

export { EstimateVarianceTable };
