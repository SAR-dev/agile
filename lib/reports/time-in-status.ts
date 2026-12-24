import type { AnalyticsInputs } from "./analytics-context";
import type { LongestWait, TimeInStatusRow } from "./analytics-types";
import { daysBetween, daysInStatus, median } from "./timeline";

/**
 * Time in status inside the window (total and median per status) and the
 * longest current waits. The window end may be in the future (the page passes
 * end-of-today), but an open segment has only lasted until now.
 */
export function timeInStatusReport({
  tickets,
  timelines,
  statusRows,
  statusById,
  filters,
  now,
  refOf,
  personOf,
  openTickets,
}: AnalyticsInputs): { timeInStatus: TimeInStatusRow[]; longestWaits: LongestWait[] } {
  const timeWindowEnd = filters.to.getTime() > now.getTime() ? now : filters.to;
  const timeInStatus: TimeInStatusRow[] = statusRows.map((status) => {
    const perTicket: number[] = [];
    let total = 0;
    for (const row of tickets) {
      const days = daysInStatus(timelines.get(row.id) ?? [], status.key, filters.from, timeWindowEnd);
      if (days > 0) {
        perTicket.push(days);
        total += days;
      }
    }
    return {
      statusKey: status.key,
      statusName: status.name,
      category: status.category,
      totalDays: Math.round(total * 100) / 100,
      medianDays: median(perTicket),
      tickets: perTicket.length,
      archived: status.archivedAt !== null,
    };
  });
  const longestWaits: LongestWait[] = openTickets
    .map((row) => {
      const segments = timelines.get(row.id) ?? [];
      const currentStart = segments.at(-1)?.from ?? row.createdAt;
      return {
        ...refOf(row),
        statusName: statusById.get(row.statusId)?.name ?? "To do",
        days: daysBetween(currentStart, now),
        assigneeName: personOf(row.assigneeId)?.name ?? null,
      };
    })
    .sort((a, b) => b.days - a.days)
    .slice(0, 10);
  return { timeInStatus, longestWaits };
}
