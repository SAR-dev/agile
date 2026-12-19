/**
 * Day grouping for the upcoming list: Today, Tomorrow, then the date. Pure, so
 * the list page and the showcase group the same way. `today` is the viewer's
 * "today" (`YYYY-MM-DD`, in their saved zone), never the runtime clock.
 */

/** The day after an ISO date, by calendar arithmetic (no time zone involved). */
export function nextDay(iso: string): string {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export type MeetingDayGroup<T> = { key: string; label: string; items: T[] };

/** Groups consecutive items by `meetingDate`; the input order (soonest first) is kept. */
export function groupMeetingsByDay<T extends { meetingDate: string }>(
  items: readonly T[],
  today: string,
  labels: { today: string; tomorrow: string; date: (iso: string) => string },
): MeetingDayGroup<T>[] {
  const tomorrow = nextDay(today);
  const groups: MeetingDayGroup<T>[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last?.key === item.meetingDate) {
      last.items.push(item);
      continue;
    }
    const label =
      item.meetingDate === today ? labels.today : item.meetingDate === tomorrow ? labels.tomorrow : labels.date(item.meetingDate);
    groups.push({ key: item.meetingDate, label, items: [item] });
  }
  return groups;
}
