"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { IssueSheet } from "@/components/issues/issue-sheet";
import { Button } from "@/components/ui/button";
import type { StatusCategory } from "@/components/ui/lozenge";
import { MonthCalendar, type MonthCalendarDay } from "@/components/ui/month-calendar";
import { CALENDAR_VIEWS, type CalendarDayEntry, type CalendarView, shiftISODate } from "@/lib/projects/calendar-model";
import { cn } from "@/lib/utils";
import { AgendaCalendar } from "./agenda-calendar";
import { UnscheduledTray } from "./unscheduled-tray";
import { useCalendarDnd } from "./use-calendar-dnd";
import { WeekCalendar } from "./week-calendar";

export type CalendarCategoryFilter = "all" | StatusCategory;

type Option = { value: string; label: string };
type TrayEntry = { id: string; label: string; projectKey?: string; number?: number };

type Props = {
  ws: string;
  workspaceId: string;
  projectKey: string;
  today: string;
  month: Date;
  day: string;
  view: CalendarView;
  /** Per-day chips for the month grid. */
  days: MonthCalendarDay[];
  /** The current window (a week, or the month grid in month view) with richer entries. */
  windowDays: { date: string; entries: CalendarDayEntry[] }[];
  category: CalendarCategoryFilter;
  showMeetings: boolean;
  overdueCount: number;
  /** More dated issues matched than the window loads. */
  truncated: boolean;
  /** All open undated issues; the tray shows only the first page of them. */
  unscheduledTotal: number;
  filters: { assignee: string; type: string; sprint: string };
  options: { assignees: Option[]; types: Option[]; sprints: Option[] };
  /** Open issues without dates, draggable onto a week day. */
  unscheduled: TrayEntry[];
};

export type CalendarPatch = Partial<{
  month: string;
  day: string;
  category: CalendarCategoryFilter;
  meetings: boolean;
  view: CalendarView;
  assignee: string;
  type: string;
  sprint: string;
}>;

const VIEW_LABEL_KEYS: Record<CalendarView, string> = { month: "viewMonth", week: "viewWeek", agenda: "viewAgenda" };

/**
 * Project calendar: month/week/agenda views over dated issues and meetings.
 * Week view supports dragging an entry (or an undated issue from the tray) onto
 * a day; issue chips open the issue sheet. Every filter lives in the URL.
 */
export function CalendarClient({
  ws,
  workspaceId,
  projectKey,
  today,
  month,
  day,
  view,
  days,
  windowDays,
  category,
  showMeetings,
  overdueCount,
  truncated,
  unscheduledTotal,
  filters,
  options,
  unscheduled,
}: Props) {
  const t = useTranslations("calendarView");
  const tc = useTranslations("common");
  const te = useTranslations("enums");
  const locale = useLocale();
  const router = useRouter();
  const base = `/w/${ws}/p/${projectKey}`;
  // The overdue badge is a filter: it narrows every view to entries whose due date passed.
  const [overdueOnly, setOverdueOnly] = React.useState(false);
  const monthValue = month.toISOString().slice(0, 7);
  const [selectedIssue, setSelectedIssue] = React.useState<string | null>(null);
  const bounds = React.useMemo(
    () => ({ from: windowDays[0]?.date ?? today, to: windowDays[windowDays.length - 1]?.date ?? today }),
    [windowDays, today],
  );

  const navigate = (patch: CalendarPatch) => {
    const params = new URLSearchParams();
    const nextView = patch.view ?? view;
    params.set("month", patch.month ?? monthValue);
    if (nextView !== "month") params.set("view", nextView);
    if (nextView === "week") params.set("day", patch.day ?? day);
    const nextCategory = patch.category ?? category;
    if (nextCategory !== "all") params.set("category", nextCategory);
    if (!(patch.meetings ?? showMeetings)) params.set("meetings", "0");
    const nextAssignee = patch.assignee ?? filters.assignee;
    if (nextAssignee) params.set("assignee", nextAssignee);
    const nextType = patch.type ?? filters.type;
    if (nextType) params.set("type", nextType);
    const nextSprint = patch.sprint ?? filters.sprint;
    if (nextSprint) params.set("sprint", nextSprint);
    router.push(`${base}/calendar?${params.toString()}`);
  };

  /** Switching view keeps the period: week anchors on today (or the month's first day), and leaving week follows its day. */
  const switchView = (next: CalendarView) => {
    if (next === view) return;
    if (next === "week") {
      const inToday = monthValue === today.slice(0, 7);
      const anchor = inToday ? today : `${monthValue}-01`;
      navigate({ view: next, day: anchor });
    } else if (view === "week") {
      navigate({ view: next, month: day.slice(0, 7) });
    } else {
      navigate({ view: next });
    }
  };

  const shiftRange = (delta: number) => {
    if (view === "week") {
      const iso = shiftISODate(day, delta * 7);
      navigate({ day: iso, month: iso.slice(0, 7) });
      return;
    }
    const date = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1));
    navigate({ month: date.toISOString().slice(0, 7) });
  };

  const onSelectEntry = (id: string) =>
    id.startsWith("meeting:") ? router.push(`${base}/meetings/${id.slice("meeting:".length)}`) : setSelectedIssue(id);

  const { shiftedWindow, moveEntry, scheduleEntry, scheduled } = useCalendarDnd({
    workspaceId,
    windowDays,
    bounds,
    moveFailed: t("moveFailed"),
  });

  const heading =
    view === "week" && windowDays.length > 0
      ? `${new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(`${windowDays[0]?.date}T00:00:00Z`))} – ${new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(`${windowDays[windowDays.length - 1]?.date}T00:00:00Z`))}`
      : new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);

  // Display-only filtering for the overdue toggle; drag and drop keeps working on the full data.
  const visibleDays = React.useMemo(
    () =>
      overdueOnly
        ? days
            .map((day) => ({ ...day, entries: (day.entries ?? []).filter((entry) => entry.overdue) }))
            .filter((day) => (day.entries ?? []).length > 0)
        : days,
    [days, overdueOnly],
  );
  const visibleWindowDays = React.useMemo(
    () =>
      overdueOnly
        ? shiftedWindow
            .map((day) => ({ ...day, entries: day.entries.filter((entry) => entry.overdue) }))
            .filter((day) => day.entries.length > 0)
        : shiftedWindow,
    [shiftedWindow, overdueOnly],
  );

  const labelFor = (value: CalendarCategoryFilter) =>
    value === "all" ? t("filterAll") : te(value === "doing" ? "issueStatus.in_progress" : (`issueStatus.${value}` as "issueStatus.todo"));

  const filterSelect = (id: string, label: string, value: string, entries: Option[], onPick: (value: string) => void) => (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(event) => onPick(event.target.value)}
      className="h-7 rounded-md border border-border bg-card px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <option value="">{label}</option>
      {entries.map((entry) => (
        <option key={entry.value} value={entry.value}>
          {entry.label}
        </option>
      ))}
    </select>
  );

  const tray = unscheduled.filter((entry) => !scheduled.has(entry.id));

  return (
    <div className="flex flex-col gap-3" data-slot="project-calendar">
      <div className="flex flex-wrap items-center gap-2" data-slot="calendar-toolbar">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("previousMonth")} onClick={() => shiftRange(-1)}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <span className="min-w-40 text-center text-sm font-semibold">{heading}</span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("nextMonth")} onClick={() => shiftRange(1)}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => navigate({ month: today.slice(0, 7), day: today })}>
          {t("today")}
        </Button>
        <span className="flex-1" />
        <fieldset className="m-0 flex gap-1 border-0 p-0">
          <legend className="sr-only">{t("viewLabel")}</legend>
          {CALENDAR_VIEWS.map((entry) => (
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

      <div className="flex flex-wrap items-center gap-2" data-slot="calendar-filters">
        {filterSelect("calendar-assignee", t("filterAssignee"), filters.assignee, options.assignees, (value) =>
          navigate({ assignee: value }),
        )}
        {filterSelect("calendar-type", t("filterType"), filters.type, options.types, (value) => navigate({ type: value }))}
        {filterSelect("calendar-sprint", t("filterSprint"), filters.sprint, options.sprints, (value) => navigate({ sprint: value }))}
        <button
          type="button"
          aria-pressed={showMeetings}
          onClick={() => navigate({ meetings: !showMeetings })}
          className={cn(
            "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
            showMeetings && "bg-primary-subtle font-medium text-primary-strong",
          )}
        >
          {t("toggleMeetings")}
        </button>
        <fieldset className="m-0 flex flex-wrap gap-1 border-0 p-0">
          <legend className="sr-only">{t("filterLabel")}</legend>
          {(["all", "todo", "doing", "done"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={category === value}
              onClick={() => navigate({ category: value })}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
                category === value && "bg-primary-subtle font-medium text-primary-strong",
              )}
            >
              {labelFor(value)}
            </button>
          ))}
        </fieldset>
        {overdueCount > 0 ? (
          <button
            type="button"
            aria-pressed={overdueOnly}
            onClick={() => setOverdueOnly((value) => !value)}
            className={cn(
              "rounded-full bg-danger-subtle px-2.5 py-1 text-xs font-medium text-danger-strong outline-none hover:bg-danger-subtle/70 focus-visible:ring-2 focus-visible:ring-ring/40",
              overdueOnly && "ring-1 ring-danger-strong/50",
            )}
          >
            {t("overdue", { count: overdueCount })}
          </button>
        ) : null}
      </div>

      {truncated ? (
        <p role="status" className="rounded-md bg-danger-subtle px-3 py-1.5 text-xs text-danger-strong">
          {t("truncated")}
        </p>
      ) : null}

      {view === "week" && tray.length > 0 ? (
        <UnscheduledTray entries={tray} total={Math.max(unscheduledTotal - (unscheduled.length - tray.length), tray.length)} />
      ) : null}

      {view === "month" ? (
        <>
          {/* A month grid is unusable on a phone, so small screens get the agenda of the same month. */}
          <div className="hidden md:block">
            <MonthCalendar
              month={month}
              today={today}
              days={visibleDays}
              hideToolbar
              maxChipsPerDay={3}
              onMonthChange={(next) => navigate({ month: next.toISOString().slice(0, 7) })}
              onSelectEntry={onSelectEntry}
            />
          </div>
          <div className="md:hidden">
            <AgendaCalendar days={visibleWindowDays} onSelect={onSelectEntry} />
          </div>
        </>
      ) : view === "week" ? (
        <WeekCalendar
          week={visibleWindowDays}
          today={today}
          onSelect={onSelectEntry}
          onDropEntry={(id, from, date) => void moveEntry(id, from, date)}
          onSchedule={(id, date) => void scheduleEntry(id, date)}
        />
      ) : (
        <AgendaCalendar days={visibleWindowDays} onSelect={onSelectEntry} />
      )}

      <IssueSheet
        workspaceId={workspaceId}
        issueKey={selectedIssue}
        open={selectedIssue !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedIssue(null);
        }}
      />
    </div>
  );
}
