import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { ticketTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { formatTicketKey } from "@/lib/utils";

export const ROADMAP_TICKET_LIMIT = 2000;

export type RoadmapTicket = {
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
 * Every live, triaged ticket of one project with only the fields the timeline
 * draws. Epics come first, then child tickets, so a capped result never drops an
 * epic in favour of unrelated work.
 */
export async function listRoadmapTickets(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
): Promise<{ tickets: RoadmapTicket[]; total: number }> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const [project] = await db
    .select({ id: P.id, key: P.key })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, "ticket:view", { workspaceId, projectId: project.id });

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
      .limit(ROADMAP_TICKET_LIMIT),
    db.select({ value: count() }).from(I).where(where),
  ]);

  return {
    tickets: rows.map(({ number, updatedAt, assigneeId, assigneeName, avatarKey, ...row }) => ({
      ...row,
      assignee:
        assigneeId && assigneeName !== null
          ? { id: assigneeId, name: assigneeName, avatarUrl: avatarUrlFor({ id: assigneeId, avatarKey }) }
          : null,
      key: formatTicketKey(project.key, number),
      updatedAt: updatedAt.toISOString(),
    })),
    total: totals[0]?.value ?? rows.length,
  };
}
