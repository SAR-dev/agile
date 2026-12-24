import type { AnalyticsInputs } from "./analytics-context";
import type { CreatedResolvedPoint, ThroughputPoint } from "./analytics-types";
import { categoryAt, weekStartOf, weekStarts } from "./timeline";

/**
 * Weekly buckets shared by throughput and created-vs-resolved: tickets finished
 * per ISO week (split by type) and created/resolved counts with the running
 * open total.
 */
export function throughputReport({ filters, tickets, timelines, doneAtByTicket, typeRows, typeById }: AnalyticsInputs): {
  throughput: { types: { key: string; name: string }[]; points: ThroughputPoint[] };
  createdResolved: CreatedResolvedPoint[];
} {
  const weeks = weekStarts(filters.from, filters.to);
  const throughputTypes = typeRows.filter((row) => tickets.some((ticket) => ticket.typeId === row.id));
  const throughputPoints: ThroughputPoint[] = weeks.map((week) => ({ week, total: 0, byType: {} }));
  const weekIndex = new Map(weeks.map((week, index) => [week, index]));
  const createdResolved: CreatedResolvedPoint[] = weeks.map((week) => ({ week, created: 0, resolved: 0, open: 0 }));
  let openAtStart = 0;
  for (const row of tickets) {
    if (row.createdAt < filters.from) {
      const category = categoryAt(timelines.get(row.id) ?? [], filters.from);
      if (category && category !== "done") openAtStart += 1;
    }
    // Weeks are whole Mondays, so the first/last week can reach outside the
    // window: only count instants that are inside it.
    const inWindow = (at: Date) => at >= filters.from && at < filters.to;
    const createdWeek = inWindow(row.createdAt) ? weekIndex.get(weekStartOf(row.createdAt)) : undefined;
    if (createdWeek !== undefined) createdResolved[createdWeek].created += 1;
    const doneAt = doneAtByTicket.get(row.id)?.at;
    if (doneAt && inWindow(doneAt)) {
      const doneWeek = weekIndex.get(weekStartOf(doneAt));
      if (doneWeek !== undefined) {
        createdResolved[doneWeek].resolved += 1;
        throughputPoints[doneWeek].total += 1;
        const typeKey = typeById.get(row.typeId)?.key ?? "task";
        throughputPoints[doneWeek].byType[typeKey] = (throughputPoints[doneWeek].byType[typeKey] ?? 0) + 1;
      }
    }
  }
  let runningOpen = openAtStart;
  for (const point of createdResolved) {
    runningOpen += point.created - point.resolved;
    point.open = Math.max(0, runningOpen);
  }
  return {
    throughput: { types: throughputTypes.map((row) => ({ key: row.key, name: row.name })), points: throughputPoints },
    createdResolved,
  };
}
