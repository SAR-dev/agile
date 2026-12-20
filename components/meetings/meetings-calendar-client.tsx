"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { AgendaCalendar } from "@/components/ui/agenda-calendar";
import { Button } from "@/components/ui/button";
import { MonthCalendar, type MonthCalendarDay } from "@/components/ui/month-calendar";
import { monthOfISODate, parseMonthParam, shiftMonth } from "@/lib/calendar/model";
import {
  MEETINGS_CALENDAR_VIEWS,
  type MeetingsCalendarView,
  type MeetingsFilterState,
  meetingsCalendarHref,
} from "@/lib/meetings/calendar-model";
import type { MeetingKind } from "@/lib/meetings/types";
import { cn } from "@/lib/utils";
import { MeetingsCalendarFilters } from "./meetings-calendar-filters";

type Props = {
  ws: string;
  /** Today in the viewer's saved time zone (`YYYY-MM-DD`). */
  today: string;
  /** The shown month as `YYYY-MM`. */
  month: string;
  view: MeetingsCalendarView;
  /** Meetings per day over the loaded window (the month grid, or the month for the agenda). */
  days: MonthCalendarDay[];
  projects: { key: string; name: string }[];
  /** Server-applied filters, kept in the URL. */
  projectKey?: string;
  search?: string;
  kind?: MeetingKind;
  showArchived?: boolean;
  canCreate: boolean;
  /** The viewer can edit at least one wiki space, which a new meeting's agenda page needs. */
  hasEditableSpace: boolean;
};

const VIEW_LABEL_KEYS: Record<MeetingsCalendarView, "viewMonth" | "viewAgenda"> = { month: "viewMonth", agenda: "viewAgenda" };

/** Workspace meetings calendar: month grid and agenda, with every filter and the period in the URL. */
export function MeetingsCalendarClient({
  ws,
  today,
  month,
  view,
  days,
  projects,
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
  const filters: MeetingsFilterState = { q: search, kind, project: projectKey, archived: showArchived };

  const go = (patch: { month?: string; view?: MeetingsCalendarView; filters?: MeetingsFilterState }) =>
    startNavigating(() =>
      router.push(meetingsCalendarHref(ws, { month: patch.month ?? month, view: patch.view ?? view, ...(patch.filters ?? filters) })),
    );
  const shift = (delta: number) => go({ month: shiftMonth(monthDate, delta).toISOString().slice(0, 7) });

  const heading = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(monthDate);
  // The agenda lists the shown month only; the grid also carries the neighbouring months' days.
  const agendaDays = days.filter((day) => day.date.startsWith(month) && (day.entries?.length ?? 0) > 0);
  const empty = agendaDays.length === 0;
  const openMeeting = (id: string) => router.push(`/w/${ws}/meetings/${id}`);
  const newHref = `/w/${ws}/meetings/new${projectKey ? `?project=${projectKey}` : ""}`;

  return (
    <div className="flex flex-col gap-3" data-slot="meetings-calendar" aria-busy={navigating || undefined}>
      <div className="flex flex-wrap items-center gap-2" data-slot="calendar-toolbar">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("previousMonth")} onClick={() => shift(-1)}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <span className="min-w-40 text-center text-sm font-semibold" aria-live="polite">
          {heading}
        </span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("nextMonth")} onClick={() => shift(1)}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => go({ month: today.slice(0, 7) })}>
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
              onClick={() => go({ view: entry })}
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
        filters={filters}
        onChange={(next) => go({ filters: next })}
        newHref={newHref}
        canCreate={canCreate}
        hasEditableSpace={hasEditableSpace}
      />

      {view === "month" ? (
        // Phones get the agenda below instead of the grid.
        <div className="hidden sm:block">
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
      ) : null}
      {empty ? (
        <p className="text-sm text-muted-foreground">{t("calendarEmpty")}</p>
      ) : (
        <div className={cn(view === "month" && "sm:hidden")}>
          <AgendaCalendar days={agendaDays} onSelect={openMeeting} />
        </div>
      )}
    </div>
  );
}
