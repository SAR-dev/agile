/** Leave as calendar chips. Pure, so the calendar's client component can share the id prefix. */
import type { MonthCalendarDay, MonthCalendarEntry } from "@/lib/calendar/model";

export const LEAVE_ID_PREFIX = "leave:";

export function leaveEntry(date: string, label: string): MonthCalendarEntry {
  return { id: `${LEAVE_ID_PREFIX}${date}`, label, kind: "meeting", muted: true };
}

/** Adds a leave chip to each day away, ahead of that day's meetings. */
export function withLeave(days: readonly MonthCalendarDay[], away: readonly string[], label: string): MonthCalendarDay[] {
  const byDate = new Map(days.map((day) => [day.date, day.entries ?? []]));
  for (const date of away) byDate.set(date, [leaveEntry(date, label), ...(byDate.get(date) ?? [])]);
  return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, entries]) => ({ date, entries }));
}
