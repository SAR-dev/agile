import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { assertCan, type Ctx } from "@/lib/permissions/can";

export type ActiveSprintView = {
  id: string;
  name: string;
  goal: string | null;
  /** ISO date strings from the `date` columns (`YYYY-MM-DD`), or null when unset. */
  startDate: string | null;
  endDate: string | null;
  incompleteCount: number;
  totalPoints: number;
  completedPoints: number;
};

/**
 * The project's active sprint with board summary stats, or null when the
 * project has no active sprint. Read-only: start/complete belong to Phase 8.
 */
export async function getActiveSprint(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ActiveSprintView | null> {
  assertCan(ctx, "issue:view", { workspaceId });
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) return null;
  const [sprint] = await db
    .select()
    .from(S)
    .where(and(eq(S.projectId, project.id), eq(S.state, "active")))
    .limit(1);
  if (!sprint) return null;
  const [stats] = await db
    .select({
      incomplete: count(sql`case when ${I.status} <> 'done' then 1 end`),
      points: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completedPoints: sql<number>`coalesce(sum(${I.estimate}) filter (where ${I.status} = 'done'), 0)`.mapWith(Number),
    })
    .from(I)
    .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
  return {
    id: sprint.id,
    name: sprint.name,
    goal: sprint.goal,
    startDate: sprint.startDate,
    endDate: sprint.endDate,
    incompleteCount: stats?.incomplete ?? 0,
    totalPoints: stats?.points ?? 0,
    completedPoints: stats?.completedPoints ?? 0,
  };
}

export type ActiveSprintCard = {
  projectId: string;
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  /** Whole days until the end date; null when the sprint has no end date. */
  daysLeft: number | null;
  pointsCommitted: number;
  pointsCompleted: number;
};

function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const end = new Date(`${date}T00:00:00Z`).getTime();
  if (Number.isNaN(end)) return null;
  return Math.ceil((end - Date.now()) / 86_400_000);
}

/** Every project's active sprint with its point totals — the home page's sprint cards. */
export async function listActiveForWorkspace(ctx: Ctx, workspaceId: string): Promise<ActiveSprintCard[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const rows = await db
    .select({
      projectId: S.projectId,
      id: S.id,
      name: S.name,
      startDate: S.startDate,
      endDate: S.endDate,
      committed: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completed: sql<number>`coalesce(sum(${I.estimate}) filter (where ${I.status} = 'done'), 0)`.mapWith(Number),
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .leftJoin(I, and(eq(I.sprintId, S.id), isNull(I.deletedAt)))
    .where(and(eq(P.workspaceId, workspaceId), eq(S.state, "active")))
    .groupBy(S.id)
    .orderBy(asc(S.startDate));
  return rows.map((row) => ({
    projectId: row.projectId,
    id: row.id,
    name: row.name,
    startDate: row.startDate,
    endDate: row.endDate,
    daysLeft: daysUntil(row.endDate),
    pointsCommitted: row.committed,
    pointsCompleted: row.completed,
  }));
}

export type SprintStats = {
  id: string;
  name: string;
  goal: string | null;
  startDate: string | null;
  endDate: string | null;
  state: "planned" | "active" | "completed";
  issueCount: number;
  openCount: number;
  pointsCommitted: number;
  pointsCompleted: number;
};

/** Every sprint in a project with issue and point totals — the sprint list page. */
export async function listForProject(ctx: Ctx, workspaceId: string, projectKey: string): Promise<SprintStats[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const rows = await db
    .select({
      id: S.id,
      name: S.name,
      goal: S.goal,
      startDate: S.startDate,
      endDate: S.endDate,
      state: S.state,
      issueCount: count(I.id),
      openCount: sql<number>`count(${I.id}) filter (where ${I.status} <> 'done')`.mapWith(Number),
      committed: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completed: sql<number>`coalesce(sum(${I.estimate}) filter (where ${I.status} = 'done'), 0)`.mapWith(Number),
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .leftJoin(I, and(eq(I.sprintId, S.id), isNull(I.deletedAt)))
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)))
    .groupBy(S.id)
    // Active first, then planned, then completed; scheduled sprints before undated ones.
    .orderBy(
      sql`case ${S.state} when 'active' then 0 when 'planned' then 1 else 2 end`,
      sql`${S.startDate} asc nulls last`,
      sql`${S.createdAt} asc`,
    );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    goal: row.goal,
    startDate: row.startDate,
    endDate: row.endDate,
    state: row.state,
    issueCount: row.issueCount,
    openCount: row.openCount,
    pointsCommitted: row.committed,
    pointsCompleted: row.completed,
  }));
}

/** One sprint inside a project, or null — the sprint report. */
export async function getSprintScoped(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
): Promise<typeof S.$inferSelect | null> {
  assertCan(ctx, "issue:view", { workspaceId });
  const [row] = await db
    .select({ sprint: S })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey), eq(S.id, sprintId)))
    .limit(1);
  return row?.sprint ?? null;
}
