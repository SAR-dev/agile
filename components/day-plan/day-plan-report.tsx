"use client";

import { Eye, EyeOff } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import type { DailyReport } from "@/lib/day-plan/types";

/** The day's invited meetings, with the hide-from-others toggle. Times show in half hours. */
export function DayPlanReport({
  report,
  busy,
  onHideMeeting,
}: {
  report: DailyReport;
  busy: boolean;
  onHideMeeting: (meetingId: string, hidden: boolean) => void;
}) {
  const t = useTranslations("dayPlan");
  const format = useFormatter();

  return (
    <section aria-labelledby="day-plan-report" className="flex flex-col gap-1.5">
      <h2 id="day-plan-report" className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {t("report.meetingsTitle")}
      </h2>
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
                  : format.dateTime(new Date(meeting.startsAt), { hour: "2-digit", minute: "2-digit", timeZone: report.timeZone })}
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
    </section>
  );
}
