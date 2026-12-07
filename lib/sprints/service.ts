import { and, count, eq, isNull, sql } from "drizzle-orm";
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
