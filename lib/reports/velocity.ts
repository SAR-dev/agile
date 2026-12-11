import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprintIssueHistory as H, sprints as S } from "@/db/schema/sprints";
import type { Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";

export type VelocityPoint = {
  sprintId: string;
  name: string;
  completedAt: string | null;
  /** Points completed in the sprint (history rows closed with outcome=completed). */
  points: number;
  issues: number;
};

/** Completed points per finished sprint, oldest first — the velocity chart's data. */
export async function getVelocity(ctx: Ctx, workspaceId: string, projectKey: string): Promise<VelocityPoint[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const rows = await db
    .select({
      sprintId: S.id,
      name: S.name,
      completedAt: S.completedAt,
      points: sql<number>`coalesce(sum(${H.estimateAtEnd}), 0)`.mapWith(Number),
      issues: count(H.issueId),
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
    issues: row.issues,
  }));
}
