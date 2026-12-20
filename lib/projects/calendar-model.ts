import type { StatusCategory } from "@/components/ui/lozenge";
import type { MonthCalendarDay, MonthCalendarEntry } from "@/components/ui/month-calendar";
import { isValidISODate, nextISODate } from "@/lib/calendar/model";

// The generic date helpers live in `lib/calendar/model`; they stay importable from here.
export { daysBetween, isValidISODate, nextISODate, shiftISODate } from "@/lib/calendar/model";

/** One issue or meeting placed on the calendar by its start/due dates. */
export type CalendarSpanIssue = {
  id: string;
  label: string;
  projectKey?: string;
  number?: number;
  category: StatusCategory;
  statusName?: string;
  /** Entry flavor: issues are the default; meetings carry their own detail route. */
  kind?: "issue" | "meeting";
  /** Timed start label for the chip, e.g. "10:00" (meetings only). */
  timeLabel?: string;
  startDate: string;
  /** Due date; omitted means a single-day entry on `startDate`. */
  endDate?: string;
  priority?: "highest" | "high" | "medium" | "low" | "lowest";
  blocked?: boolean;
  assignee?: { id: string; name: string; avatarUrl?: string | null } | null;
  /** Due date already passed while the issue is still open. */
  overdue?: boolean;
  /** Which dates the issue really has, so a drop knows what to move. */
  hasStartDate?: boolean;
  hasDueDate?: boolean;
};

/** What the project calendar can show; the selected one lives in the URL. */
export const CALENDAR_VIEWS = ["month", "week", "agenda"] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

/** Drag payload types: an existing entry vs an undated issue from the tray. */
export const CALENDAR_DRAG_TYPE = "application/x-calendar-entry";
export const CALENDAR_TRAY_DRAG_TYPE = "application/x-unscheduled";

/** A dragged entry: its id and the day the chip was grabbed on (a span shows on several days). */
export type CalendarDragPayload = { id: string; from: string };

export function encodeDragPayload(payload: CalendarDragPayload): string {
  return JSON.stringify(payload);
}

export function decodeDragPayload(raw: string): CalendarDragPayload | null {
  try {
    const value = JSON.parse(raw) as Partial<CalendarDragPayload>;
    return typeof value.id === "string" && typeof value.from === "string" && isValidISODate(value.from)
      ? { id: value.id, from: value.from }
      : null;
  } catch {
    return null;
  }
}

export function calendarViewFromParam(value: string | null | undefined): CalendarView {
  return CALENDAR_VIEWS.find((view) => view === value) ?? "month";
}

/** An entry on one concrete day, with whether the span continues past that day. */
export type CalendarDayEntry = CalendarSpanIssue & {
  date: string;
  continuesBefore: boolean;
  continuesAfter: boolean;
};

/**
 * Expand start-to-due spans into per-day entries clamped to `[from, to]`, with
 * continuation flags so a week/agenda view can draw one span instead of
 * pretending every day is a fresh chip.
 */
export function entriesByDay(entries: readonly CalendarSpanIssue[], bounds: { from: string; to: string }): Map<string, CalendarDayEntry[]> {
  const byDate = new Map<string, CalendarDayEntry[]>();
  for (const entry of entries) {
    // Bad data can have due < start; show it as the span between the two rather than hiding it.
    const spanStart = entry.endDate && entry.endDate < entry.startDate ? entry.endDate : entry.startDate;
    const endUnclamped = entry.endDate && entry.endDate > entry.startDate ? entry.endDate : entry.startDate;
    const start = spanStart.localeCompare(bounds.from) > 0 ? spanStart : bounds.from;
    const end = endUnclamped.localeCompare(bounds.to) < 0 ? endUnclamped : bounds.to;
    if (end < start) continue;
    for (let date = start; ; date = nextISODate(date)) {
      const dayEntry: CalendarDayEntry = {
        ...entry,
        date,
        continuesBefore: date > spanStart,
        continuesAfter: date < endUnclamped,
      };
      const list = byDate.get(date);
      if (list) list.push(dayEntry);
      else byDate.set(date, [dayEntry]);
      if (date >= end) break;
    }
  }
  return byDate;
}

/** Per-day chips for `MonthCalendar` (the month view). */
export function expandCalendarDays(issues: readonly CalendarSpanIssue[], bounds: { from: string; to: string }): MonthCalendarDay[] {
  return [...entriesByDay(issues, bounds).entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, entries]) => ({
      date,
      entries: entries.map(
        (entry): MonthCalendarEntry => ({
          id: entry.id,
          label: entry.label,
          projectKey: entry.projectKey,
          number: entry.number,
          category: entry.category,
          statusName: entry.statusName,
          startDate: entry.startDate,
          endDate: entry.endDate,
          kind: entry.kind ?? "issue",
          timeLabel: entry.timeLabel,
          overdue: entry.overdue,
        }),
      ),
    }));
}

/** Keep only entries in `category` (null keeps all); days left empty are dropped. */
export function filterCalendarDays(days: readonly MonthCalendarDay[], category: StatusCategory | null): MonthCalendarDay[] {
  if (!category) return days.map((d) => ({ ...d, entries: [...(d.entries ?? [])] }));
  return days.flatMap((d) => {
    const entries = (d.entries ?? []).filter((e) => e.category === category);
    return entries.length > 0 ? [{ date: d.date, entries }] : [];
  });
}

/** Same category filter for the richer day entries used by the week and agenda views. */
export function filterEntriesByDay(
  days: ReadonlyMap<string, CalendarDayEntry[]>,
  category: StatusCategory | null,
): Map<string, CalendarDayEntry[]> {
  if (!category) return new Map(days);
  const filtered = new Map<string, CalendarDayEntry[]>();
  for (const [date, entries] of days) {
    const kept = entries.filter((entry) => entry.category === category);
    if (kept.length > 0) filtered.set(date, kept);
  }
  return filtered;
}
