import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { issueTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { formatIssueKey } from "@/lib/utils";

export const ROADMAP_ISSUE_LIMIT = 2000;

export type RoadmapIssue = {
  id: string;
  key: string;
  title: string;
  category: string;
  typeParentRule: string;
  parentId: string | null;
  startDate: string | null;
  dueDate: string | null;
  releaseId: string | null;
  updatedAt: string;
  status: string;
  statusName: string;
  typeKey: string;
  typeName: string;
  typeColor: string;
  assignee: { id: string; name: string; avatarUrl: string | null } | null;
};

/**
 * Every live, triaged issue of one project with only the fields the timeline
 * draws. Epics come first, then child issues, so a capped result never drops an
 * epic in favour of unrelated work.
 */
export async function listRoadmapIssues(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
): Promise<{ issues: RoadmapIssue[]; total: number }> {
  assertCan(ctx, "issue:view", { workspaceId });
  const [project] = await db
    .select({ id: P.id, key: P.key })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, "issue:view", { workspaceId, projectId: project.id });

  const where = and(eq(I.projectId, project.id), isNull(I.deletedAt), eq(I.inTriage, false));
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: I.id,
        number: I.number,
        title: I.title,
        category: ST.category,
        typeParentRule: IT.parentRule,
        parentId: I.parentId,
        startDate: I.startDate,
        dueDate: I.dueDate,
        releaseId: I.releaseId,
        updatedAt: I.updatedAt,
        status: ST.key,
        statusName: ST.name,
        typeKey: IT.key,
        typeName: IT.name,
        typeColor: IT.color,
        assigneeId: U.id,
        assigneeName: U.name,
        avatarKey: U.avatarKey,
      })
      .from(I)
      .innerJoin(ST, eq(ST.id, I.statusId))
      .innerJoin(IT, eq(IT.id, I.typeId))
      .leftJoin(U, eq(U.id, I.assigneeId))
      .where(where)
      .orderBy(sql`case when ${IT.parentRule} = 'none' then 0 when ${I.parentId} is not null then 1 else 2 end`, desc(I.rank), desc(I.id))
      .limit(ROADMAP_ISSUE_LIMIT),
    db.select({ value: count() }).from(I).where(where),
  ]);

  return {
    issues: rows.map(({ number, updatedAt, assigneeId, assigneeName, avatarKey, ...row }) => ({
      ...row,
      assignee:
        assigneeId && assigneeName !== null
          ? { id: assigneeId, name: assigneeName, avatarUrl: avatarUrlFor({ id: assigneeId, avatarKey }) }
          : null,
      key: formatIssueKey(project.key, number),
      updatedAt: updatedAt.toISOString(),
    })),
    total: totals[0]?.value ?? rows.length,
  };
}
