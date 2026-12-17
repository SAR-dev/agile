import { and, desc, eq, isNull, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueEvents as IE, savedFilters as SF } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { listIssuesPage } from "@/lib/issues/read-model";
import { storedToParams } from "@/lib/issues/saved-filters";
import type { IssueSummary } from "@/lib/issues/types";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { listActiveForWorkspace } from "@/lib/sprints/queries";

export type DashboardSprint = {
  id: string;
  name: string;
  projectKey: string;
  projectName: string;
  pointsCommitted: number;
  pointsCompleted: number;
  daysLeft: number | null;
};

export type DashboardActivity = {
  id: string;
  actorId: string;
  actorName: string;
  actorAvatarUrl?: string | null;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  projectKey: string;
  number: number;
  title: string;
};

export type DashboardSavedView = {
  id: string;
  label: string;
  shared: boolean;
  mine: boolean;
  projectKey: string;
  params: Record<string, string>;
};

export type DashboardData = {
  myOpenIssues: IssueSummary[];
  sprints: DashboardSprint[];
  recentActivity: DashboardActivity[];
  savedViews: DashboardSavedView[];
};

/** Everything the workspace dashboard widgets need, in four bounded queries. */
export async function getDashboardData(ctx: Ctx, workspaceId: string): Promise<DashboardData> {
  assertCan(ctx, "issue:view", { workspaceId });
  const activityConditions: SQL[] = [eq(P.workspaceId, workspaceId), isNull(I.deletedAt)];
  if (!isOwnerIn(ctx, workspaceId)) {
    activityConditions.push(
      sql`(not exists (select 1 from "project_members" r where r.project_id = ${I.projectId}) or exists (select 1 from "project_members" pm where pm.project_id = ${I.projectId} and pm.user_id = ${ctx.userId}))`,
    );
  }

  const [minePage, activeSprints, activityRows, savedRows, projectRows] = await Promise.all([
    // Top 8 by updated_at in SQL (was: a 50-row rank window re-sorted in JS,
    // which could miss the real most-recent eight).
    listIssuesPage(ctx, workspaceId, undefined, { assigneeId: ctx.userId, openOnly: true, sort: "updated", limit: 8 }),
    listActiveForWorkspace(ctx, workspaceId),
    db
      .select({
        id: IE.id,
        actorId: IE.actorId,
        actorName: U.name,
        actorAvatarKey: U.avatarKey,
        type: IE.type,
        payload: IE.payload,
        createdAt: IE.createdAt,
        projectKey: P.key,
        number: I.number,
        title: I.title,
      })
      .from(IE)
      .innerJoin(I, eq(I.id, IE.issueId))
      .innerJoin(P, eq(P.id, I.projectId))
      .innerJoin(U, eq(U.id, IE.actorId))
      .where(and(...activityConditions))
      .orderBy(desc(IE.id))
      .limit(10),
    db
      .select({ id: SF.id, name: SF.name, shared: SF.shared, userId: SF.userId, query: SF.query, projectKey: P.key })
      .from(SF)
      .innerJoin(P, eq(P.id, SF.projectId))
      .where(
        and(
          eq(SF.workspaceId, workspaceId),
          or(eq(SF.userId, ctx.userId), eq(SF.shared, true)),
          isOwnerIn(ctx, workspaceId)
            ? undefined
            : sql`(not exists (select 1 from "project_members" r where r.project_id = ${P.id}) or exists (select 1 from "project_members" pm where pm.project_id = ${P.id} and pm.user_id = ${ctx.userId}))`,
        ),
      )
      .orderBy(desc(SF.updatedAt))
      .limit(8),
    db.select({ id: P.id, key: P.key, name: P.name }).from(P).where(eq(P.workspaceId, workspaceId)),
  ]);

  const projectById = new Map(projectRows.map((row) => [row.id, row]));

  return {
    myOpenIssues: minePage.items,
    sprints: activeSprints.map((sprint) => ({
      id: sprint.id,
      name: sprint.name,
      projectKey: projectById.get(sprint.projectId)?.key ?? "",
      projectName: projectById.get(sprint.projectId)?.name ?? "",
      pointsCommitted: sprint.pointsCommitted,
      pointsCompleted: sprint.pointsCompleted,
      daysLeft: sprint.daysLeft,
    })),
    recentActivity: activityRows.map((row) => ({
      id: String(row.id),
      actorId: row.actorId,
      actorName: row.actorName,
      actorAvatarUrl: avatarSrc(row.actorId, row.actorAvatarKey),
      type: row.type,
      payload: row.payload as Record<string, unknown>,
      createdAt: row.createdAt.toISOString(),
      projectKey: row.projectKey,
      number: row.number,
      title: row.title,
    })),
    savedViews: savedRows.map((row) => ({
      id: row.id,
      label: row.name,
      shared: row.shared,
      mine: row.userId === ctx.userId,
      projectKey: row.projectKey,
      params: storedToParams(row.query),
    })),
  };
}
