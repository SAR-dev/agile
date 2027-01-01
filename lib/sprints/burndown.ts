import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketEvents as IE } from "@/db/schema/tickets";
import { formatDate } from "@/lib/format/date";
import type { Ctx } from "@/lib/permissions/can";
import { isSprintEntryCompleted, loadSprintScope, scopeWeight } from "./scope";
import type { BurndownPoint } from "./types";

/**
 * Simple burndown built from history: committed points minus everything finished by
 * that day, weighted by each ticket's `estimateAtAdd` snapshot (current estimate as
 * fallback for pre-history rows; plain ticket counts when the sprint has no points).
 * Completion dates come from the `status_changed → done` event, falling back to
 * `updatedAt` for tickets whose transition predates the event log. Days after today
 * carry no actual value while the sprint is still running.
 */
export async function sprintBurndown(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
  locale = "en",
): Promise<BurndownPoint[]> {
  const { sprint, entries } = await loadSprintScope(ctx, workspaceId, projectKey, sprintId);

  const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
  const start = sprint.startDate ?? dateOnly(sprint.startedAt ?? sprint.createdAt);
  const end = sprint.endDate ?? dateOnly(sprint.completedAt ?? new Date());
  if (start > end) return [];

  const scope = new Map(entries.map((entry) => [entry.ticketId, entry]));
  const ticketIds = entries.map((entry) => entry.ticketId);
  if (ticketIds.length === 0) return [];
  const weightByTicket = new Map(entries.map((entry) => [entry.ticketId, scopeWeight(entry)]));
  const snapshotPoints = (id: string) => weightByTicket.get(id) ?? 0;
  const committedPoints = entries.reduce((sum, entry) => sum + scopeWeight(entry), 0);
  // Points-less teams still get a burndown: fall back to counting tickets.
  const countMode = committedPoints <= 0;
  const points = (id: string) => (countMode ? 1 : snapshotPoints(id));
  const committed = countMode ? ticketIds.length : committedPoints;

  // Only tickets counted as completed by the sprint report burn down. A ticket
  // removed mid-flight stays in committed scope but does not count as finished.
  const completedIds = [...new Set(entries.filter(isSprintEntryCompleted).map((entry) => entry.ticketId))];
  const finishedAt = new Map<string, Date>();
  if (completedIds.length > 0) {
    const events = await db
      .select({ ticketId: IE.ticketId, payload: IE.payload, createdAt: IE.createdAt })
      .from(IE)
      .where(and(inArray(IE.ticketId, completedIds), eq(IE.type, "status_changed")));
    for (const event of events) {
      if (event.payload.toCategory !== "done" && event.payload.to !== "done") continue;
      const previous = finishedAt.get(event.ticketId);
      if (!previous || event.createdAt < previous) finishedAt.set(event.ticketId, event.createdAt);
    }
    for (const id of completedIds) {
      const row = scope.get(id);
      if (row?.category === "done" && !finishedAt.has(id)) finishedAt.set(id, row.updatedAt);
    }
  }

  const days: string[] = [];
  for (let cursor = new Date(`${start}T00:00:00Z`); cursor <= new Date(`${end}T00:00:00Z`); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (cursor.getUTCDay() !== 0 && cursor.getUTCDay() !== 6) days.push(cursor.toISOString().slice(0, 10));
  }
  if (days.length === 0) return [];

  const today = dateOnly(new Date());
  // Days are weekdays only, so "today" may be absent (weekend): the last
  // actual point is the most recent weekday on or before today.
  const lastActual = sprint.state === "completed" ? days.length - 1 : days.reduce((acc, day, index) => (day <= today ? index : acc), -1);
  return days.map((day, index) => {
    const closedBy = [...finishedAt.entries()].filter(([, at]) => dateOnly(at) <= day).reduce((sum, [id]) => sum + points(id), 0);
    return {
      day: formatDate(day, locale),
      ideal: Math.round(committed * (1 - index / Math.max(1, days.length - 1)) * 10) / 10,
      actual: index <= lastActual ? Math.round((committed - closedBy) * 10) / 10 : null,
    };
  });
}
