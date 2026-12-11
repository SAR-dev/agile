import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I, issueEvents as IE } from "@/db/schema/issues";
import { sprintIssueHistory as H } from "@/db/schema/sprints";
import { statuses as ST } from "@/db/schema/workspaces";
import { formatDate } from "@/lib/format/date";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { sprintScoped } from "./scoped";
import type { BurndownPoint } from "./types";

/**
 * Simple burndown built from history: committed points minus everything finished by
 * that day, weighted by each issue's `estimateAtAdd` snapshot (current estimate as
 * fallback for pre-history rows; plain issue counts when the sprint has no points).
 * Completion dates come from the `status_changed → done` event, falling back to
 * `updatedAt` for issues whose transition predates the event log. Days after today
 * carry no actual value while the sprint is still running.
 */
export async function sprintBurndown(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<BurndownPoint[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const { sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);

  const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
  const start = sprint.startDate ?? dateOnly(sprint.startedAt ?? sprint.createdAt);
  const end = sprint.endDate ?? dateOnly(sprint.completedAt ?? new Date());
  if (start > end) return [];

  // Everything that ever belonged to this sprint defines its scope. Each issue's
  // weight is its estimate snapshot from when it joined (latest stint wins), so
  // mid-sprint estimate edits do not rewrite history; issues that predate the
  // history fall back to their current estimate (A8).
  const historyRows = await db
    .select({ issueId: H.issueId, estimateAtAdd: H.estimateAtAdd, addedAt: H.addedAt })
    .from(H)
    .where(eq(H.sprintId, sprint.id))
    .orderBy(H.addedAt);
  const historyIssueIds = historyRows.map((row) => row.issueId);
  const snapshotByIssue = new Map<string, string | null>();
  for (const row of historyRows) snapshotByIssue.set(row.issueId, row.estimateAtAdd);
  const current = await db
    .select({ id: I.id, estimate: I.estimate, category: ST.category, updatedAt: I.updatedAt })
    .from(I)
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
  const scope = new Map(current.map((row) => [row.id, row]));
  const missing = [...new Set(historyIssueIds)].filter((id) => !scope.has(id));
  if (missing.length > 0) {
    const rows = await db
      .select({ id: I.id, estimate: I.estimate, category: ST.category, updatedAt: I.updatedAt })
      .from(I)
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(inArray(I.id, missing));
    for (const row of rows) scope.set(row.id, row);
  }

  const issueIds = [...scope.keys()];
  if (issueIds.length === 0) return [];
  const snapshotPoints = (id: string) => {
    const snapshot = snapshotByIssue.get(id);
    return snapshot !== undefined && snapshot !== null ? Number(snapshot) : Number(scope.get(id)?.estimate ?? 0);
  };
  const committedPoints = issueIds.reduce((sum, id) => sum + snapshotPoints(id), 0);
  // Points-less teams still get a burndown: fall back to counting issues.
  const countMode = committedPoints <= 0;
  const points = (id: string) => (countMode ? 1 : snapshotPoints(id));
  const committed = countMode ? issueIds.length : committedPoints;

  // Earliest "done" per issue; the event log is the history, `updatedAt` the fallback.
  const finishedAt = new Map<string, Date>();
  const events = await db
    .select({ issueId: IE.issueId, payload: IE.payload, createdAt: IE.createdAt })
    .from(IE)
    .where(and(inArray(IE.issueId, issueIds), eq(IE.type, "status_changed")));
  for (const event of events) {
    if (event.payload.toCategory !== "done" && event.payload.to !== "done") continue;
    const previous = finishedAt.get(event.issueId);
    if (!previous || event.createdAt < previous) finishedAt.set(event.issueId, event.createdAt);
  }
  for (const id of issueIds) {
    const row = scope.get(id);
    if (row?.category === "done" && !finishedAt.has(id)) finishedAt.set(id, row.updatedAt);
  }

  const days: string[] = [];
  for (let cursor = new Date(`${start}T00:00:00Z`); cursor <= new Date(`${end}T00:00:00Z`); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (cursor.getUTCDay() !== 0 && cursor.getUTCDay() !== 6) days.push(cursor.toISOString().slice(0, 10));
  }
  if (days.length === 0) return [];

  const today = dateOnly(new Date());
  const lastActual = sprint.state === "completed" ? days.length - 1 : days.lastIndexOf(today);
  return days.map((day, index) => {
    const closedBy = [...finishedAt.entries()].filter(([, at]) => dateOnly(at) <= day).reduce((sum, [id]) => sum + points(id), 0);
    return {
      day: formatDate(day),
      ideal: Math.round(committed * (1 - index / Math.max(1, days.length - 1)) * 10) / 10,
      actual: index <= lastActual ? Math.round((committed - closedBy) * 10) / 10 : null,
    };
  });
}
