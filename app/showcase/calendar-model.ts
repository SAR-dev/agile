import type { StatusCategory } from "@/components/ui/lozenge";
import type { MonthCalendarDay, MonthCalendarEntry } from "@/components/ui/month-calendar";

/** One ticket placed on the calendar by its start/due dates (the P1 Gantt `start_date` foundation). */
export type CalendarSpanTicket = {
  id: string;
  label: string;
  projectKey?: string;
  number?: number;
  category: StatusCategory;
  statusName?: string;
  kind?: "ticket" | "meeting";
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
 * `[from, to]` so a span crossing the month boundary only fills the visible days.
 * The first day carries the full chip; later days render as continuation bars.
 */
export function expandCalendarDays(tickets: readonly CalendarSpanTicket[], bounds: { from: string; to: string }): MonthCalendarDay[] {
  const byDate = new Map<string, MonthCalendarEntry[]>();
  for (const ticket of tickets) {
    const start = ticket.startDate.localeCompare(bounds.from) > 0 ? ticket.startDate : bounds.from;
    const endUnclamped = ticket.endDate ?? ticket.startDate;
    const end = endUnclamped.localeCompare(bounds.to) < 0 ? endUnclamped : bounds.to;
    if (end < start) continue;
    for (let date = start; ; date = nextISODate(date)) {
      const entry: MonthCalendarEntry = {
        id: ticket.id,
        label: ticket.label,
        projectKey: ticket.projectKey,
        number: ticket.number,
        category: ticket.category,
        statusName: ticket.statusName,
        startDate: ticket.startDate,
        endDate: ticket.endDate,
        kind: ticket.kind ?? "ticket",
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
