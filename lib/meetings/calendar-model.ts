import type { MonthCalendarDay, MonthCalendarEntry } from "@/components/ui/month-calendar";
import { monthBounds, monthGridBounds, monthKey, monthOfISODate, parseMonthParam } from "@/lib/calendar/model";
import { formatTimeOfDay } from "@/lib/format/date";
import type { MeetingRow } from "./access";
import { MEETING_KINDS, type MeetingKind } from "./types";

/** What the meetings calendar can show; the selected one lives in the URL. Month falls back to the agenda on phones. */
export const MEETINGS_CALENDAR_VIEWS = ["month", "agenda"] as const;
export type MeetingsCalendarView = (typeof MEETINGS_CALENDAR_VIEWS)[number];

/** The filters the list and the calendar share, kept in the URL as `q`, `kind`, `project` and `archived=1`. */
export type MeetingsFilterState = {
  q?: string;
  kind?: MeetingKind;
  project?: string;
  archived?: boolean;
};

export type MeetingsCalendarParams = {
  /** First day (UTC) of the shown month. */
  month: Date;
  view: MeetingsCalendarView;
  query: string;
  kind?: MeetingKind;
  /** The raw `project` value; the caller checks it against the projects the viewer can see. */
  project?: string;
  includeArchived: boolean;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** URL state to calendar params; every invalid value falls back to its default (the viewer's current month, month view, no filter). */
export function parseMeetingsCalendarParams(raw: RawParams, todayIso: string): MeetingsCalendarParams {
  return {
    month: parseMonthParam(first(raw.month)) ?? monthOfISODate(todayIso),
    view: MEETINGS_CALENDAR_VIEWS.find((view) => view === first(raw.view)) ?? "month",
    query: first(raw.q)?.trim() ?? "",
    kind: MEETING_KINDS.find((kind) => kind === first(raw.kind)),
    project: first(raw.project) || undefined,
    includeArchived: first(raw.archived) === "1",
  };
}

/** The days to load: the month grid (it spills into the neighbouring months) for the month view, the month itself for the agenda. */
export function meetingsCalendarWindow(month: Date, view: MeetingsCalendarView): { from: string; to: string } {
  return view === "agenda" ? monthBounds(month) : monthGridBounds(month);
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

function filterParams(filters: MeetingsFilterState): [string, string][] {
  const out: [string, string][] = [];
  const q = filters.q?.trim();
  if (q) out.push(["q", q]);
  if (filters.kind) out.push(["kind", filters.kind]);
  if (filters.project) out.push(["project", filters.project]);
  if (filters.archived) out.push(["archived", "1"]);
  return out;
}

function withQuery(path: string, params: URLSearchParams): string {
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

/** The list page with the shared filters. */
export function meetingsListHref(ws: string, filters: MeetingsFilterState = {}): string {
  return withQuery(`/w/${ws}/meetings`, new URLSearchParams(filterParams(filters)));
}

/** The calendar page; `month` is `YYYY-MM` and `view` is left out for the default month view. */
export function meetingsCalendarHref(ws: string, state: MeetingsFilterState & { month?: Date | string; view?: MeetingsCalendarView } = {}): string {
  const params = new URLSearchParams();
  if (state.month) params.set("month", typeof state.month === "string" ? state.month : monthKey(state.month));
  if (state.view && state.view !== "month") params.set("view", state.view);
  for (const [key, value] of filterParams(state)) params.set(key, value);
  return withQuery(`/w/${ws}/meetings/calendar`, params);
}
