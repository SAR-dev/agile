"use client";

import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { dayPlanRangeReportAction } from "@/app/actions/day-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { RangeReport } from "@/lib/day-plan/types";

/**
 * Your own history over a range: the items you worked on, grouped by day.
 * There is no person picker and no durations; this view is yours alone.
 */
export function DayPlanRange({ workspaceId, initial }: { workspaceId: string; initial: RangeReport }) {
  const t = useTranslations("dayPlan");
  const format = useFormatter();
  const [from, setFrom] = React.useState(initial.from);
  const [to, setTo] = React.useState(initial.to);
  const [report, setReport] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);

  const reversed = from !== "" && to !== "" && to < from;
  const ready = from !== "" && to !== "" && !reversed;

  const run = async () => {
    setBusy(true);
    try {
      const result = await dayPlanRangeReportAction({ workspaceId, from, to });
      if (result.ok) setReport(result.data);
      else toast.error(result.error.message);
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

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
        <Button type="button" size="sm" disabled={busy || !ready} onClick={() => void run()}>
          {busy ? <Spinner className="size-3.5" /> : null}
          {t("range.run")}
        </Button>
      </div>

      {reversed ? (
        <p role="alert" className="text-xs text-destructive">
          {t("range.reversed")}
        </p>
      ) : null}

      {/* The inputs can be changed without running: say what the list below belongs to. */}
      <p className="text-xs text-muted-foreground">{t("range.showing", { from: report.from, to: report.to })}</p>

      {report.days.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("range.empty")}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {report.days.map((dayReport) => (
            <div key={dayReport.day} className="flex flex-col gap-1">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {format.dateTime(new Date(`${dayReport.day}T12:00:00Z`), { dateStyle: "medium", timeZone: report.timeZone })}
              </h3>
              <ul className="flex flex-col divide-y divide-border/60 rounded-lg border border-border">
                {dayReport.items.map((item) => (
                  <li key={`${item.sourceType}:${item.sourceId}`} className="truncate px-3 py-1.5 text-sm">
                    {item.source?.href ? (
                      <a href={item.source.href} className="hover:underline">
                        {item.source.target}
                      </a>
                    ) : item.source ? (
                      <span>{item.source.target}</span>
                    ) : (
                      <span className="text-muted-foreground">{t("unavailable")}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
