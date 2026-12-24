import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprintTicketHistory as H, sprints as S } from "@/db/schema/sprints";
import type { Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";

export type VelocityPoint = {
  sprintId: string;
  name: string;
  completedAt: string | null;
  /** Points completed in the sprint (history rows closed with outcome=completed). */
  points: number;
  tickets: number;
};

/** Mean completed points over the most recent `count` finished sprints, in whole points (0 when history is empty). */
export async function getRecentVelocityAverage(ctx: Ctx, workspaceId: string, projectKey: string, count = 3): Promise<number> {
  const velocity = await getVelocity(ctx, workspaceId, projectKey);
  const recent = velocity.slice(-Math.max(1, count));
  if (recent.length === 0) return 0;
  return Math.round(recent.reduce((sum, point) => sum + point.points, 0) / recent.length);
}

/** Completed points per finished sprint, oldest first — the velocity chart's data. */
export async function getVelocity(ctx: Ctx, workspaceId: string, projectKey: string): Promise<VelocityPoint[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const rows = await db
    .select({
      sprintId: S.id,
      name: S.name,
      completedAt: S.completedAt,
      points: sql<number>`coalesce(sum(${H.estimateAtEnd}), 0)`.mapWith(Number),
      tickets: count(H.ticketId),
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .leftJoin(H, and(eq(H.sprintId, S.id), eq(H.outcome, "completed")))
    .where(and(eq(P.workspaceId, workspaceId), eq(P.id, project.id), eq(S.state, "completed")))
    .groupBy(S.id)
    .orderBy(sql`${S.completedAt} asc nulls last`, sql`${S.createdAt} asc`);
  return rows.map((row) => ({
    sprintId: row.sprintId,
    name: row.name,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    points: row.points,
    tickets: row.tickets,
  }));
}
