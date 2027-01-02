"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/format/date";
import type { MeetingSeriesLink, MeetingSeriesView } from "@/lib/meetings/types";

/** Previous and next meeting of a "Create next" series; renders nothing outside a series. */
export function MeetingSeriesNav({ ws, previous, next }: { ws: string } & MeetingSeriesView) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  if (!previous && !next) return null;
  const link = (label: string, meeting: MeetingSeriesLink) => (
    <Link href={`/w/${ws}/meetings/${meeting.id}`} className="text-primary-strong underline">
      {label}: {formatDate(meeting.meetingDate, locale, "UTC")}
    </Link>
  );
  return (
    <nav aria-label={t("series")} className="flex flex-wrap justify-between gap-2 text-sm" data-slot="meeting-series">
      <span>{previous ? link(t("previousMeeting"), previous) : null}</span>
      <span>{next ? link(t("nextMeeting"), next) : null}</span>
    </nav>
  );
}
