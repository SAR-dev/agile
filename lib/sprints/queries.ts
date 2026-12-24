import { and, asc, count, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprintTicketHistory as H, sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, effectiveProjectRole } from "@/lib/permissions/can";
import { daysUntil } from "@/lib/time";
import type { ActiveSprintCard, ActiveSprintView, SprintStats } from "./types";

/**
 * The project's active sprint with board summary stats, or null when the
 * project has no active sprint. Read-only; lifecycle changes live in this service.
 */
export async function getActiveSprint(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ActiveSprintView | null> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) return null;
  // Restricted projects: unlisted members get the same 404 as a missing sprint.
  assertCan(ctx, "ticket:view", { workspaceId, projectId: project.id });
  const [sprint] = await db
    .select()
    .from(S)
    .where(and(eq(S.projectId, project.id), eq(S.state, "active")))
    .limit(1);
  if (!sprint) return null;
  const [stats] = await db
    .select({
      incomplete: count(sql`case when ${ST.category} <> 'done' then 1 end`),
      points: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completedPoints: sql<number>`coalesce(sum(${I.estimate}) filter (where ${ST.category} = 'done'), 0)`.mapWith(Number),
    })
    .from(I)
    .leftJoin(ST, eq(ST.id, I.statusId))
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

/** Every project's active sprint with its point totals — the home page's sprint cards. */
export async function listActiveForWorkspace(ctx: Ctx, workspaceId: string): Promise<ActiveSprintCard[]> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const rows = await db
    .select({
      projectId: S.projectId,
      id: S.id,
      name: S.name,
      startDate: S.startDate,
      endDate: S.endDate,
      committed: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completed: sql<number>`coalesce(sum(${I.estimate}) filter (where ${ST.category} = 'done'), 0)`.mapWith(Number),
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .leftJoin(I, and(eq(I.sprintId, S.id), isNull(I.deletedAt)))
    .leftJoin(ST, eq(ST.id, I.statusId))
    .where(and(eq(P.workspaceId, workspaceId), eq(S.state, "active")))
    .groupBy(S.id)
    .orderBy(asc(S.startDate));
  // Restricted projects the caller is not listed on contribute no card.
  return rows
    .filter((row) => effectiveProjectRole(ctx, { workspaceId, projectId: row.projectId }) !== null)
    .map((row) => ({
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

/** Every sprint in a project with ticket and point totals — the sprint list page. */
export async function listForProject(ctx: Ctx, workspaceId: string, projectKey: string): Promise<SprintStats[]> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) return [];
  assertCan(ctx, "ticket:view", { workspaceId, projectId: project.id });
  const rows = await db
    .select({
      id: S.id,
      name: S.name,
      goal: S.goal,
      startDate: S.startDate,
      endDate: S.endDate,
      state: S.state,
      ticketCount: count(I.id),
      openCount: sql<number>`count(${I.id}) filter (where ${ST.category} <> 'done')`.mapWith(Number),
      committed: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completed: sql<number>`coalesce(sum(${I.estimate}) filter (where ${ST.category} = 'done'), 0)`.mapWith(Number),
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .leftJoin(I, and(eq(I.sprintId, S.id), isNull(I.deletedAt)))
    .leftJoin(ST, eq(ST.id, I.statusId))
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
    ticketCount: row.ticketCount,
    openCount: row.openCount,
    pointsCommitted: row.committed,
    pointsCompleted: row.completed,
  }));
}

/**
 * Tickets this sprint actually carried over at completion: distinct tickets whose
 * history row for this sprint closed as incomplete_to_backlog/incomplete_to_sprint.
 * Zero while the sprint is still running (outcomes are written at completion).
 */
export async function sprintCarryoverCount(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<number> {
  const sprint = await getSprintScoped(ctx, workspaceId, projectKey, sprintId);
  if (!sprint) return 0;
  const [row] = await db
    .select({ value: sql<number>`count(distinct ${H.ticketId})::int` })
    .from(H)
    .where(and(eq(H.sprintId, sprint.id), sql`${H.outcome} in ('incomplete_to_backlog', 'incomplete_to_sprint')`));
  return row?.value ?? 0;
}

/** One sprint inside a project, or null — the sprint report. */
export async function getSprintScoped(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
): Promise<typeof S.$inferSelect | null> {
  assertCan(ctx, "ticket:view", { workspaceId });
  // Route params are untrusted: a non-UUID id must be a 404, not a Postgres error.
  if (!z.uuid().safeParse(sprintId).success) return null;
  const [row] = await db
    .select({ sprint: S })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey), eq(S.id, sprintId)))
    .limit(1);
  if (!row) return null;
  try {
    assertCan(ctx, "ticket:view", { workspaceId, projectId: row.sprint.projectId });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) return null;
    throw error;
  }
  return row.sprint;
}
