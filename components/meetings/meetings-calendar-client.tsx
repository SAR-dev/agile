"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { MonthCalendar, type MonthCalendarDay } from "@/components/ui/month-calendar";
import { monthOfISODate, parseMonthParam, shiftISODate, shiftMonth, weekBounds } from "@/lib/calendar/model";
import {
  MEETINGS_CALENDAR_VIEWS,
  type MeetingsCalendarView,
  type MeetingsFilterState,
  meetingsCalendarHref,
  type WeekDay,
} from "@/lib/meetings/calendar-model";
import type { MeetingKind } from "@/lib/meetings/types";
import { LEAVE_ID_PREFIX } from "@/lib/people/leave-entries";
import { cn } from "@/lib/utils";
import { MeetingsCalendarFilters } from "./meetings-calendar-filters";
import { MeetingsWeekView } from "./meetings-week-view";

type Props = {
  ws: string;
  /** Today in the viewer's saved time zone (`YYYY-MM-DD`). */
  today: string;
  /** The shown month as `YYYY-MM` (the month of `date` in the week view). */
  month: string;
  /** Any day (`YYYY-MM-DD`) of the shown week; anchors the week view. */
  date: string;
  view: MeetingsCalendarView;
  /** Meetings per day over the loaded window: the month grid, or the shown week for the phone agenda. */
  days: MonthCalendarDay[];
  /** The week view's seven days with their all-day and timed meetings; needed when `view` is `week`. */
  weekDays?: WeekDay[];
  /** The viewer's saved time zone, used for the "now" line. */
  timeZone?: string;
  projects: { key: string; name: string }[];
  places?: { id: string; name: string }[];
  /** Whose calendars can be picked; the filter is hidden without them. */
  members?: { id: string; name: string }[];
  viewerId?: string;
  /** Server-applied filters, kept in the URL. */
  memberId?: string;
  placeId?: string;
  projectKey?: string;
  search?: string;
  kind?: MeetingKind;
  showArchived?: boolean;
  canCreate: boolean;
  /** The viewer can edit at least one wiki space, which a new meeting's agenda page needs. */
  hasEditableSpace: boolean;
};

const VIEW_LABEL_KEYS: Record<MeetingsCalendarView, "viewMonth" | "viewWeek"> = { month: "viewMonth", week: "viewWeek" };

/** Workspace meetings calendar: a month grid or an Outlook-style week, with every filter and the period in the URL. */
export function MeetingsCalendarClient({
  ws,
  today,
  month,
  date,
  view,
  days,
  weekDays,
  timeZone,
  projects,
  places,
  placeId,
  members,
  memberId,
  viewerId,
  projectKey,
  search,
  kind,
  showArchived = false,
  canCreate,
  hasEditableSpace,
}: Props) {
  const t = useTranslations("meetings");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [navigating, startNavigating] = React.useTransition();
  const monthDate = React.useMemo(() => parseMonthParam(month) ?? monthOfISODate(today), [month, today]);
  const filters: MeetingsFilterState = { q: search, kind, project: projectKey, place: placeId, member: memberId, archived: showArchived };

  const go = (patch: { month?: string; date?: string; view?: MeetingsCalendarView; filters?: MeetingsFilterState }) =>
    startNavigating(() =>
      router.push(
        meetingsCalendarHref(ws, {
          month: patch.month ?? month,
          date: patch.date ?? date,
          view: patch.view ?? view,
          ...(patch.filters ?? filters),
        }),
      ),
    );
  const isWeek = view === "week";
  const shift = (delta: number) =>
    isWeek ? go({ date: shiftISODate(date, delta * 7) }) : go({ month: shiftMonth(monthDate, delta).toISOString().slice(0, 7) });
  const goToday = () => (isWeek ? go({ date: today }) : go({ month: today.slice(0, 7) }));
  // Switching views keeps the period: month -> the week of today (or the 1st of another month), week -> its month.
  const switchView = (next: MeetingsCalendarView) => {
    if (next === view) return;
    if (next === "week") go({ view: "week", date: today.startsWith(month) ? today : `${month}-01` });
    else go({ view: "month", month: date.slice(0, 7) });
  };

  const week = weekBounds(date);
  const heading = isWeek
    ? new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).formatRange(
        new Date(`${week.from}T00:00:00Z`),
        new Date(`${week.to}T00:00:00Z`),
      )
    : new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(monthDate);
  // The month's phone agenda lists the shown month only (the grid also carries the neighbouring months' days); the week's lists the week.
  const empty = (isWeek ? days : days.filter((day) => day.date.startsWith(month))).every((day) => (day.entries?.length ?? 0) === 0);
  // A leave entry is not a meeting: it opens the People page.
  const openMeeting = (id: string) => router.push(`/w/${ws}/meetings/${id.startsWith(LEAVE_ID_PREFIX) ? "people" : id}`);
  const newHref = `/w/${ws}/meetings/new${projectKey ? `?project=${projectKey}` : ""}`;

  return (
    <div className="flex flex-col gap-3" data-slot="meetings-calendar" aria-busy={navigating || undefined}>
      <div className="flex flex-wrap items-center gap-2" data-slot="calendar-toolbar">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={tc(isWeek ? "previousWeek" : "previousMonth")}
          onClick={() => shift(-1)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <span className="min-w-40 text-center text-sm font-semibold" aria-live="polite">
          {heading}
        </span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc(isWeek ? "nextWeek" : "nextMonth")} onClick={() => shift(1)}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={goToday}>
          {t("dateToday")}
        </Button>
        <span className="flex-1" />
        <fieldset className="m-0 flex gap-1 border-0 p-0">
          <legend className="sr-only">{t("calendarViewLabel")}</legend>
          {MEETINGS_CALENDAR_VIEWS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={view === entry}
              onClick={() => switchView(entry)}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
                view === entry && "bg-primary-subtle font-medium text-primary-strong",
              )}
            >
              {t(VIEW_LABEL_KEYS[entry])}
            </button>
          ))}
        </fieldset>
      </div>

      <MeetingsCalendarFilters
        projects={projects}
        places={places}
        members={members}
        viewerId={viewerId}
        filters={filters}
        onChange={(next) => go({ filters: next })}
        newHref={newHref}
        canCreate={canCreate}
        hasEditableSpace={hasEditableSpace}
      />

      {view === "month" ? (
        // Phones get the agenda below instead of the grid.
        <div className="block">
          <MonthCalendar
            month={monthDate}
            today={today}
            days={days}
            hideToolbar
            onMonthChange={(next) => go({ month: next.toISOString().slice(0, 7) })}
            onSelectEntry={openMeeting}
            maxChipsPerDay={3}
          />
        </div>
      ) : (
        <div className="block">
          <MeetingsWeekView days={weekDays ?? []} today={today} timeZone={timeZone} onSelect={openMeeting} />
        </div>
      )}
      {empty ? <p className="text-sm text-muted-foreground">{t(isWeek ? "calendarEmptyWeek" : "calendarEmpty")}</p> : null}
    </div>
  );
}
