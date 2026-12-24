import type { AnalyticsInputs } from "./analytics-context";
import type { AgingGroup } from "./analytics-types";
import { currentRunStart, daysBetween } from "./timeline";

/** Aging work in progress: open tickets by time since work started, grouped by status. */
export function agingReport({
  openTickets,
  timelines,
  statusById,
  statusRows,
  now,
  agingDays,
  refOf,
  personOf,
  firstDoingAt,
}: AnalyticsInputs): AgingGroup[] {
  const agingGroups = new Map<string, AgingGroup>();
  for (const row of openTickets) {
    const startedAt = firstDoingAt(row) ?? row.createdAt;
    const ageDays = daysBetween(startedAt, now);
    const currentDays = daysBetween(currentRunStart(timelines.get(row.id) ?? []) ?? row.createdAt, now);
    const status = statusById.get(row.statusId);
    const groupKey = status?.key ?? "todo";
    const group = agingGroups.get(groupKey) ?? {
      statusKey: groupKey,
      statusName: status?.name ?? "To do",
      category: status?.category ?? "todo",
      items: [],
    };
    // Sort by historical age, but a reopened ticket is only stale if the
    // CURRENT run is long: it just received attention.
    group.items.push({ ...refOf(row), assignee: personOf(row.assigneeId), ageDays, currentDays, stale: currentDays > agingDays });
    agingGroups.set(groupKey, group);
  }
  const statusRank = new Map(statusRows.map((row, index) => [row.key, index]));
  return [...agingGroups.values()]
    .map((group) => ({ ...group, items: group.items.sort((a, b) => b.ageDays - a.ageDays).slice(0, 50) }))
    .sort((a, b) => (statusRank.get(a.statusKey) ?? 0) - (statusRank.get(b.statusKey) ?? 0));
}
