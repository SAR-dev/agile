import type { AnalyticsInputs } from "./analytics-context";
import type { WorkloadRow } from "./analytics-types";

const DAY_MS = 86_400_000;

/** Workload by assignee over open work, with unassigned pinned last. */
export function workloadReport({ openTickets, personOf, now }: AnalyticsInputs): WorkloadRow[] {
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weekEnd = new Date(todayStart.getTime() + 7 * DAY_MS);
  const workloadMap = new Map<string | null, WorkloadRow>();
  for (const row of openTickets) {
    const entry = workloadMap.get(row.assigneeId) ?? {
      userId: row.assigneeId,
      name: personOf(row.assigneeId)?.name ?? "Unassigned",
      avatarUrl: personOf(row.assigneeId)?.avatarUrl ?? null,
      open: 0,
      points: 0,
      overdue: 0,
      dueSoon: 0,
    };
    entry.open += 1;
    entry.points += row.estimate ? Number(row.estimate) : 0;
    if (row.dueDate) {
      const due = new Date(`${row.dueDate}T00:00:00Z`);
      if (due < todayStart) entry.overdue += 1;
      else if (due <= weekEnd) entry.dueSoon += 1;
    }
    workloadMap.set(row.assigneeId, entry);
  }
  return [...workloadMap.values()].sort((a, b) => {
    if (a.userId === null) return 1;
    if (b.userId === null) return -1;
    return b.open - a.open;
  });
}
