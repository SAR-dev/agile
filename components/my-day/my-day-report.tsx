"use client";

import { CalendarClock, Download, Eye, EyeOff, ListChecks, Timer } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { StatTile } from "@/components/ui/stat-tile";
import { downloadCsv, toCsv } from "@/lib/export/csv";
import type { DailyReport } from "@/lib/my-day/types";
import { formatDuration } from "./duration";

/** CSV of one day: totals, every item and every meeting, all in seconds. */
export function reportCsv(report: DailyReport): string {
  return toCsv(
    ["day", report.day],
    [
      ["time_zone", report.timeZone],
      ["item_seconds", String(report.totals.itemSeconds)],
      ["meeting_seconds", String(report.totals.meetingSeconds)],
      ["span_seconds", String(report.totals.spanSeconds)],
      [],
      ["kind", "title", "seconds", "rolled_over"],
      ...report.items.map((item) => ["item", item.source?.target ?? item.sourceId, String(item.seconds), item.rolledOver ? "yes" : ""]),
      ...report.meetings.map((meeting) => ["meeting", meeting.title, String(meeting.seconds), ""]),
      ...report.carryover.map((entry) => ["carryover", entry.source?.target ?? entry.sourceId, "0", "yes"]),
    ],
  );
}

/** The day in numbers: totals, meetings, and the CSV download. */
export function MyDayReport({
  report,
  busy,
  onHideMeeting,
}: {
  report: DailyReport;
  busy: boolean;
  onHideMeeting: (meetingId: string, hidden: boolean) => void;
}) {
  const t = useTranslations("myDay");
  const format = useFormatter();

  const download = () => downloadCsv(`my-day-${report.day}.csv`, reportCsv(report));

  return (
    <section aria-labelledby="my-day-report" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="my-day-report" className="text-sm font-semibold">
          {t("report.title")}
        </h2>
        <Button type="button" size="sm" variant="secondary" onClick={download}>
          <Download className="size-3.5" /> {t("report.csv")}
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <StatTile label={t("report.items")} value={formatDuration(report.totals.itemSeconds)} icon={<ListChecks />} className="w-full" />
        <StatTile
          label={t("report.meetings")}
          value={formatDuration(report.totals.meetingSeconds)}
          icon={<CalendarClock />}
          className="w-full"
        />
        <StatTile
          label={t("report.span")}
          value={formatDuration(report.totals.spanSeconds)}
          hint={t("report.spanHint")}
          icon={<Timer />}
          className="w-full"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("report.meetingsTitle")}</h3>
        {report.meetings.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("report.noMeetings")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
            {report.meetings.map((meeting) => (
              <li key={meeting.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <a href={meeting.href} className="min-w-0 flex-1 truncate hover:underline">
                  {meeting.title}
                </a>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {meeting.allDay
                    ? t("report.allDay")
                    : `${format.dateTime(new Date(meeting.startsAt), { hour: "2-digit", minute: "2-digit", timeZone: report.timeZone })} · ${formatDuration(meeting.seconds)}`}
                </span>
                {meeting.done ? <span className="text-xs text-status-done-fg">{t("report.done")}</span> : null}
                {meeting.hidden ? <Lozenge tone="neutral">{t("hidden")}</Lozenge> : null}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6"
                  aria-label={meeting.hidden ? t("show") : t("hide")}
                  title={meeting.hidden ? t("show") : t("hide")}
                  disabled={busy}
                  onClick={() => onHideMeeting(meeting.id, !meeting.hidden)}
                >
                  {meeting.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
