"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { dayPlanRangeReportAction } from "@/app/actions/day-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RangeReport } from "@/lib/day-plan/types";
import { downloadCsv, toCsv } from "@/lib/export/csv";
import { formatDuration } from "./duration";

/** CSV of a range report: the person's totals first, then one line per source. */
export function rangeCsv(report: RangeReport): string {
  return toCsv(
    ["from", report.from],
    [
      ["to", report.to],
      ["person", report.person.name],
      ["time_zone", report.timeZone],
      ["item_seconds", String(report.person.itemSeconds)],
      ["meeting_seconds", String(report.person.meetingSeconds)],
      ["span_seconds", String(report.person.spanSeconds)],
      [],
      ["kind", "title", "seconds"],
      ...report.items.map((item) => [item.sourceType, item.source?.target ?? item.sourceId, String(item.seconds)]),
    ],
  );
}

/**
 * The range report: one person, any two dates, with the same totals as the day
 * report and a per-source breakdown. Any member may run it for anyone who
 * uses Day plan (hidden items stay out for others, as everywhere).
 */
export function DayPlanRange({
  workspaceId,
  people,
  initial,
}: {
  workspaceId: string;
  people: { userId: string; name: string; title: string | null }[];
  initial: RangeReport;
}) {
  const t = useTranslations("dayPlan");
  const [from, setFrom] = React.useState(initial.from);
  const [to, setTo] = React.useState(initial.to);
  const [userId, setUserId] = React.useState(initial.userId);
  const [report, setReport] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);

  const reversed = from !== "" && to !== "" && to < from;
  const ready = from !== "" && to !== "" && !reversed;

  const run = async () => {
    setBusy(true);
    try {
      const result = await dayPlanRangeReportAction({ workspaceId, from, to, userId });
      if (result.ok) setReport(result.data);
      else toast.error(result.error.message);
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const download = () => downloadCsv(`day-plan-${report.from}_${report.to}.csv`, rangeCsv(report));

  return (
    <section aria-labelledby="day-plan-range" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3">
      <h2 id="day-plan-range" className="text-sm font-semibold">
        {t("range.title")}
      </h2>
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <label htmlFor="range-from" className="text-xs text-muted-foreground">
            {t("range.from")}
          </label>
          <Input id="range-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-8 w-40" />
        </div>
        <div className="grid gap-1">
          <label htmlFor="range-to" className="text-xs text-muted-foreground">
            {t("range.to")}
          </label>
          <Input id="range-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-8 w-40" />
        </div>
        <Select value={userId} onValueChange={setUserId}>
          <SelectTrigger aria-label={t("range.person")} className="h-8 w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {people.map((person) => (
              <SelectItem key={person.userId} value={person.userId}>
                {person.title ? `${person.name} · ${person.title}` : person.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" size="sm" disabled={busy || !ready} onClick={() => void run()}>
          {busy ? <Spinner className="size-3.5" /> : null}
          {t("range.run")}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={download}>
          <Download className="size-3.5" /> {t("range.csv")}
        </Button>
      </div>

      {reversed ? (
        <p role="alert" className="text-xs text-destructive">
          {t("range.reversed")}
        </p>
      ) : null}

      {/* The inputs can be changed without running: say what the numbers below belong to. */}
      <p className="text-xs text-muted-foreground">{t("range.showing", { name: report.person.name, from: report.from, to: report.to })}</p>

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex items-baseline gap-1.5">
          <dt className="text-muted-foreground">{t("range.items")}</dt>
          <dd className="font-medium tabular-nums">{formatDuration(report.person.itemSeconds)}</dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="text-muted-foreground">{t("range.meetings")}</dt>
          <dd className="font-medium tabular-nums">{formatDuration(report.person.meetingSeconds)}</dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="text-muted-foreground">{t("range.span")}</dt>
          <dd className="font-medium tabular-nums">{formatDuration(report.person.spanSeconds)}</dd>
        </div>
      </dl>

      {report.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("range.empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("range.source")}</TableHead>
              <TableHead className="text-right">{t("range.time")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.items.map((item) => (
              <TableRow key={`${item.sourceType}:${item.sourceId}`}>
                <TableCell className="max-w-0 truncate">
                  {item.source ? (
                    <a href={item.source.href} className="hover:underline">
                      {item.source.target}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">{t("unavailable")}</span>
                  )}
                </TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums">{formatDuration(item.seconds)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
