import { and, desc, eq, isNull, notInArray, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projects as P } from "@/db/schema/projects";
import { tickets as I, ticketEvents as IE, savedFilters as SF } from "@/db/schema/tickets";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import type { ParamRecord } from "@/lib/search-params";
import { COMMENT_EVENT_TYPES } from "@/lib/tickets/event-refs";
import { storedToParams } from "@/lib/tickets/saved-filters";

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
  params: ParamRecord;
};

/** Columns every activity feed selects, so the dashboard and project feeds share a shape. */
const activityColumns = {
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
};

type ActivityRow = {
  id: number;
  actorId: string;
  actorName: string;
  actorAvatarKey: string | null;
  type: string;
  payload: unknown;
  createdAt: Date;
  projectKey: string;
  number: number;
  title: string;
};

function toActivity(row: ActivityRow): DashboardActivity {
  return {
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
  };
}

/** Restricts rows to projects the caller can see; owners see every project. */
function visibleProjectCondition(ctx: Ctx, workspaceId: string): SQL | undefined {
  if (isOwnerIn(ctx, workspaceId)) return undefined;
  return sql`(not exists (select 1 from "project_members" r where r.project_id = ${I.projectId}) or exists (select 1 from "project_members" pm where pm.project_id = ${I.projectId} and pm.user_id = ${ctx.userId}))`;
}

export type WorkspaceFeed = {
  recentActivity: DashboardActivity[];
  savedViews: DashboardSavedView[];
};

/** Home's activity and saved-view widgets (folded in from the retired dashboard), in two bounded queries. */
export async function getWorkspaceFeed(ctx: Ctx, workspaceId: string): Promise<WorkspaceFeed> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const activityConditions = [
    eq(P.workspaceId, workspaceId),
    isNull(I.deletedAt),
    notInArray(IE.type, [...COMMENT_EVENT_TYPES]),
    visibleProjectCondition(ctx, workspaceId),
  ];

  const [activityRows, savedRows] = await Promise.all([
    db
      .select(activityColumns)
      .from(IE)
      .innerJoin(I, eq(I.id, IE.ticketId))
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
          sql`(${SF.userId} = ${ctx.userId} or ${SF.shared})`,
          isOwnerIn(ctx, workspaceId)
            ? undefined
            : sql`(not exists (select 1 from "project_members" r where r.project_id = ${P.id}) or exists (select 1 from "project_members" pm where pm.project_id = ${P.id} and pm.user_id = ${ctx.userId}))`,
        ),
      )
      .orderBy(desc(SF.updatedAt))
      .limit(8),
  ]);

  return {
    recentActivity: activityRows.map(toActivity),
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

/** Recent activity inside one project, in the same shape as the dashboard feed. */
export async function recentProjectActivity(ctx: Ctx, workspaceId: string, projectKey: string, limit = 6): Promise<DashboardActivity[]> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const rows = await db
    .select(activityColumns)
    .from(IE)
    .innerJoin(I, eq(I.id, IE.ticketId))
    .innerJoin(P, eq(P.id, I.projectId))
    .innerJoin(U, eq(U.id, IE.actorId))
    .where(
      and(
        eq(P.workspaceId, workspaceId),
        eq(P.key, projectKey),
        isNull(I.deletedAt),
        notInArray(IE.type, [...COMMENT_EVENT_TYPES]),
        visibleProjectCondition(ctx, workspaceId),
      ),
    )
    .orderBy(desc(IE.id))
    .limit(limit);
  return rows.map(toActivity);
}
