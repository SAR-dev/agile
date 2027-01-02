import type { MonthCalendarDay, MonthCalendarEntry } from "@/lib/calendar/model";
import {
  isValidISODate,
  monthGridBounds,
  monthKey,
  monthOfISODate,
  nextISODate,
  parseMonthParam,
  shiftISODate,
  weekBounds,
  weekDates,
} from "@/lib/calendar/model";
import { MINUTES_PER_DAY } from "@/lib/calendar/week-layout";
import { zonedParts } from "@/lib/calendar/zoned";
import { formatTimeOfDay } from "@/lib/format/date";
import type { MeetingRow } from "./access";
import { MEETING_KINDS, type MeetingKind } from "./types";

/** What the meetings calendar can show; the selected one lives in the URL. On phones both views fall back to an agenda list. */
export const MEETINGS_CALENDAR_VIEWS = ["month", "week"] as const;
export type MeetingsCalendarView = (typeof MEETINGS_CALENDAR_VIEWS)[number];

/** The filters the list and the calendar share, kept in the URL as `q`, `kind`, `project`, `place` and `archived=1`. */
export type MeetingsFilterState = {
  q?: string;
  kind?: MeetingKind;
  project?: string;
  /** Place id. */
  place?: string;
  /** User id: only meetings this member attends (calendar only). */
  member?: string;
  archived?: boolean;
};

/** A timed meeting without a saved duration is drawn (and treated elsewhere, e.g. the list) as this long. */
export const DEFAULT_MEETING_MINUTES = 60;

export type MeetingsCalendarParams = {
  /** First day (UTC) of the shown month. */
  month: Date;
  /** `YYYY-MM-DD` anchoring the week view: the week containing it is shown. */
  date: string;
  view: MeetingsCalendarView;
  query: string;
  kind?: MeetingKind;
  /** The raw `project` value; the caller checks it against the projects the viewer can see. */
  project?: string;
  /** The raw `place` value; the caller checks it against the workspace's places. */
  place?: string;
  /** The raw `member` value; the caller checks it against the workspace's members. */
  member?: string;
  includeArchived: boolean;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * URL state to calendar params; every invalid value falls back to its default (the viewer's current month and day,
 * month view, no filter). An old `view=agenda` link has no view of its own any more and shows the month.
 */
export function parseMeetingsCalendarParams(raw: RawParams, todayIso: string): MeetingsCalendarParams {
  const rawDate = first(raw.date);
  const date = isValidISODate(rawDate) ? rawDate : todayIso;
  return {
    month: parseMonthParam(first(raw.month)) ?? monthOfISODate(date),
    date,
    view: MEETINGS_CALENDAR_VIEWS.find((view) => view === first(raw.view)) ?? "month",
    query: first(raw.q)?.trim() ?? "",
    kind: MEETING_KINDS.find((kind) => kind === first(raw.kind)),
    project: first(raw.project) || undefined,
    place: first(raw.place) || undefined,
    member: first(raw.member) || undefined,
    includeArchived: first(raw.archived) === "1",
  };
}

/**
 * The days to load: the month grid (it spills into the neighbouring months) for the month view; for the week view the
 * week plus a day either side, because a meeting's stored day is the creator's and the viewer's zone can put it on the
 * neighbouring day (`meetingWeekDays` then places it by its instant).
 */
export function meetingsCalendarWindow(month: Date, view: MeetingsCalendarView, date?: string): { from: string; to: string } {
  if (view !== "week") return monthGridBounds(month);
  const week = weekBounds(date ?? `${monthKey(month)}-01`);
  return { from: shiftISODate(week.from, -1), to: shiftISODate(week.to, 1) };
}

type CalendarMeeting = Pick<MeetingRow, "id" | "title" | "meetingDate" | "startsAt" | "archivedAt">;

/**
 * Meetings as per-day calendar chips. `timeLabel` is the start in the viewer's time zone (all-day meetings have
 * none); an archived meeting is muted and says so in its label. Input order is kept within a day.
 */
export function meetingCalendarDays(
  rows: readonly CalendarMeeting[],
  opts: { locale: string; timeZone?: string; archivedLabel: string },
): MonthCalendarDay[] {
  const byDate = new Map<string, MonthCalendarEntry[]>();
  for (const row of rows) {
    const archived = row.archivedAt != null;
    const entry: MonthCalendarEntry = {
      id: row.id,
      label: archived ? `${row.title} (${opts.archivedLabel})` : row.title,
      kind: "meeting",
      timeLabel: row.startsAt ? formatTimeOfDay(row.startsAt.toISOString(), opts.locale, opts.timeZone) : undefined,
      muted: archived || undefined,
    };
    const list = byDate.get(row.meetingDate);
    if (list) list.push(entry);
    else byDate.set(row.meetingDate, [entry]);
  }
  return [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([date, entries]) => ({ date, entries }));
}

/** One meeting (or the part of it that falls on one day) drawn as a block on the week's time grid. */
export type WeekTimedBlock = {
  /** Unique per block: a meeting that crosses midnight has one block on each day. */
  key: string;
  id: string;
  label: string;
  /** Minutes since midnight in the viewer's zone, `0..1440`. */
  startMinute: number;
  endMinute: number;
  /** `10:30 – 11:30` in the viewer's zone. */
  timeLabel: string;
  /** Just the start, `10:30`, for the agenda row. */
  startLabel: string;
  muted?: boolean;
  /** The meeting started on the previous day / runs on into the next one. */
  continuesBefore?: boolean;
  continuesAfter?: boolean;
};

export type WeekDay = {
  date: string;
  /** Meetings without a start time. */
  allDay: MonthCalendarEntry[];
  /** Timed meetings, ordered by start. */
  timed: WeekTimedBlock[];
};

type WeekMeeting = CalendarMeeting & Pick<MeetingRow, "durationMinutes">;

/**
 * The seven days of the week containing `anchor` (Monday first), with each meeting placed by its instant in the
 * viewer's zone: all-day meetings by their stored day, timed ones by start and duration, a meeting that runs past
 * midnight split into one block per day.
 */
export function meetingWeekDays(
  rows: readonly WeekMeeting[],
  anchor: string,
  opts: { locale: string; timeZone?: string; archivedLabel: string },
): WeekDay[] {
  const days = new Map<string, WeekDay>(weekDates(anchor).map((date) => [date, { date, allDay: [], timed: [] }]));
  const clock = (instant: Date) => formatTimeOfDay(instant.toISOString(), opts.locale, opts.timeZone);

  for (const row of rows) {
    const archived = row.archivedAt != null;
    const label = archived ? `${row.title} (${opts.archivedLabel})` : row.title;
    if (!row.startsAt) {
      days.get(row.meetingDate)?.allDay.push({ id: row.id, label, kind: "meeting", muted: archived || undefined });
      continue;
    }
    const end = new Date(row.startsAt.getTime() + (row.durationMinutes ?? DEFAULT_MEETING_MINUTES) * 60_000);
    const start = zonedParts(row.startsAt, opts.timeZone);
    const stop = zonedParts(end, opts.timeZone);
    const timeLabel = `${clock(row.startsAt)} – ${clock(end)}`;
    const block = (
      date: string,
      startMinute: number,
      endMinute: number,
      edges: Pick<WeekTimedBlock, "continuesBefore" | "continuesAfter">,
    ) =>
      days.get(date)?.timed.push({
        key: `${row.id}:${date}`,
        id: row.id,
        label,
        startMinute,
        endMinute,
        timeLabel,
        startLabel: clock(row.startsAt as Date),
        muted: archived || undefined,
        ...edges,
      });

    if (stop.date === start.date) {
      block(start.date, start.minute, Math.max(stop.minute, start.minute), {});
    } else if (stop.date === nextISODate(start.date) && stop.minute === 0) {
      // Ends exactly at midnight: it belongs to the first day only.
      block(start.date, start.minute, MINUTES_PER_DAY, {});
    } else {
      block(start.date, start.minute, MINUTES_PER_DAY, { continuesAfter: true });
      block(nextISODate(start.date), 0, stop.date === nextISODate(start.date) ? stop.minute : MINUTES_PER_DAY, { continuesBefore: true });
    }
  }

  const result = [...days.values()];
  for (const day of result)
    day.timed.sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute || a.label.localeCompare(b.label));
  return result;
}

/** The week as per-day chips for the agenda list phones get: all-day meetings first, then timed ones by start. */
export function weekAgendaDays(week: readonly WeekDay[]): MonthCalendarDay[] {
  return week.map((day) => ({
    date: day.date,
    entries: [
      ...day.allDay,
      ...day.timed.map(
        (block): MonthCalendarEntry => ({
          id: block.id,
          label: block.label,
          kind: "meeting",
          timeLabel: block.startLabel,
          muted: block.muted,
        }),
      ),
    ],
  }));
}

function filterParams(filters: MeetingsFilterState): [string, string][] {
  const out: [string, string][] = [];
  const q = filters.q?.trim();
  if (q) out.push(["q", q]);
  if (filters.kind) out.push(["kind", filters.kind]);
  if (filters.project) out.push(["project", filters.project]);
  if (filters.place) out.push(["place", filters.place]);
  if (filters.member) out.push(["member", filters.member]);
  if (filters.archived) out.push(["archived", "1"]);
  return out;
}

function withQuery(path: string, params: URLSearchParams): string {
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/** The list page with the shared filters. */
export function meetingsListHref(ws: string, filters: MeetingsFilterState = {}): string {
  // The list has no member filter.
  return withQuery(`/w/${ws}/meetings`, new URLSearchParams(filterParams({ ...filters, member: undefined })));
}

/**
 * The calendar page. The month view is anchored by `month` (`YYYY-MM`), the week view by `date` (`YYYY-MM-DD`, with
 * `view=week`); the other view's anchor is left out, and `view` is left out for the default month view.
 */
export function meetingsCalendarHref(
  ws: string,
  state: MeetingsFilterState & { month?: Date | string; date?: string; view?: MeetingsCalendarView } = {},
): string {
  const params = new URLSearchParams();
  if (state.view === "week") {
    params.set("view", "week");
    if (state.date) params.set("date", state.date);
  } else if (state.month) {
    params.set("month", typeof state.month === "string" ? state.month : monthKey(state.month));
  }
  for (const [key, value] of filterParams(state)) params.set(key, value);
  return withQuery(`/w/${ws}/meetings/calendar`, params);
}
