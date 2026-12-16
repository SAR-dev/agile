import type { StatusCategory } from "@/components/ui/lozenge";
import type { MonthCalendarDay, MonthCalendarEntry } from "@/components/ui/month-calendar";

/** One issue placed on the calendar by its start/due dates (promoted from the `/showcase` calendar demo). */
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
};

/** Next ISO date after `iso` (UTC arithmetic only — calendar dates have no timezone). */
export function nextISODate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Expand start-to-due spans into per-day entries for `MonthCalendar`, clamped to
 * `[from, to]` so a span crossing the boundary only fills the visible days.
 * The first day carries the full chip; later days render as continuation bars.
 */
export function expandCalendarDays(issues: readonly CalendarSpanIssue[], bounds: { from: string; to: string }): MonthCalendarDay[] {
  const byDate = new Map<string, MonthCalendarEntry[]>();
  for (const issue of issues) {
    const start = issue.startDate.localeCompare(bounds.from) > 0 ? issue.startDate : bounds.from;
    const endUnclamped = issue.endDate ?? issue.startDate;
    const end = endUnclamped.localeCompare(bounds.to) < 0 ? endUnclamped : bounds.to;
    if (end < start) continue;
    for (let date = start; ; date = nextISODate(date)) {
      const entry: MonthCalendarEntry = {
        id: issue.id,
        label: issue.label,
        projectKey: issue.projectKey,
        number: issue.number,
        category: issue.category,
        statusName: issue.statusName,
        startDate: issue.startDate,
        endDate: issue.endDate,
        kind: issue.kind ?? "issue",
        timeLabel: issue.timeLabel,
      };
      const list = byDate.get(date);
      if (list) list.push(entry);
      else byDate.set(date, [entry]);
      if (date >= end) break;
    }
  }
  return [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([date, entries]) => ({ date, entries }));
}

/** Keep only entries in `category` (null keeps all); days left empty are dropped. */
export function filterCalendarDays(days: readonly MonthCalendarDay[], category: StatusCategory | null): MonthCalendarDay[] {
  if (!category) return days.map((d) => ({ ...d, entries: [...(d.entries ?? [])] }));
  return days.flatMap((d) => {
    const entries = (d.entries ?? []).filter((e) => e.category === category);
    return entries.length > 0 ? [{ date: d.date, entries }] : [];
  });
}
