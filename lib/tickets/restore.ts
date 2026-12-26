import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { ticketTypes as IT } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { recordSprintJoin } from "@/lib/sprints/history";
import { lockProjectHierarchy, lockProjectRanks, unusedRank } from "./locks";
import { splitKey } from "./lookup";
import { getByKey, writeEvent } from "./read-model";
import type { TicketDetail } from "./types";
import { validateParent } from "./validate";

/**
 * Restore a soft-deleted (archived) ticket from trash (A12a). Uses the same
 * permission as delete (owner, or the reporter for members) and loads the
 * row including deleted ones, scoped to its project like every other path.
 */
export async function restoreTicket(ctx: Ctx, workspaceId: string, key: string): Promise<TicketDetail> {
  const { projectKey, number } = splitKey(key);
  const project = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)))
    .limit(1)
    .then((rows) => rows[0]);
  if (!project) throw new NotFoundError("Project not found");
  const [ticket] = await db
    .select({
      id: I.id,
      reporterId: I.reporterId,
      sprintId: I.sprintId,
      estimate: I.estimate,
      parentId: I.parentId,
      typeId: I.typeId,
      rank: I.rank,
    })
    .from(I)
    .where(and(eq(I.projectId, project.id), eq(I.number, number), isNotNull(I.deletedAt)))
    .limit(1);
  if (!ticket) throw new NotFoundError("Ticket not found");
  assertCan(ctx, "ticket:delete", { workspaceId, projectId: project.id, ownerId: ticket.reporterId });
  await db.transaction(async (tx) => {
    await lockProjectHierarchy(tx, project.id);
    // Locked so a concurrent completion cannot finish the sprint between this check and the join.
    const [sprint] = ticket.sprintId ? await tx.select({ state: S.state }).from(S).where(eq(S.id, ticket.sprintId)).for("update") : [];
    const [type] = await tx.select().from(IT).where(eq(IT.id, ticket.typeId));
    if (ticket.parentId && type) {
      const [parent] = await tx
        .select({ id: I.id })
        .from(I)
        .where(and(eq(I.id, ticket.parentId), isNull(I.deletedAt)));
      // The parent's type may have changed while the ticket was in the trash.
      if (parent) await validateParent(tx, type, parent.id, project.id, ticket.id);
      else if (type.parentRule === "subtask") throw new ValidationError({ key: "ticketParentArchived" });
      // Anything else comes back detached, like the children of an archived ticket.
      else {
        await tx.update(I).set({ parentId: null }).where(eq(I.id, ticket.id));
        await writeEvent(tx, ticket.id, ctx.userId, "field_changed", { field: "parentId", from: ticket.parentId, to: null });
      }
    }
    await lockProjectRanks(tx, project.id);
    const rank = await unusedRank(tx, project.id, ticket.id, ticket.rank);
    await tx.update(I).set({ deletedAt: null, rank }).where(eq(I.id, ticket.id));
    if (ticket.sprintId) {
      if (sprint && sprint.state !== "completed") await recordSprintJoin(tx, ticket.sprintId, ticket.id, ticket.estimate);
      // The sprint finished while the ticket was in the trash: it returns to the backlog.
      else await tx.update(I).set({ sprintId: null }).where(eq(I.id, ticket.id));
    }
    await writeEvent(tx, ticket.id, ctx.userId, "field_changed", { field: "deleted", from: true, to: false });
  });
  return getByKey(ctx, workspaceId, key);
}
