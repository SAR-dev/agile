import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { labels as L, projects as P, projectFields as PF } from "@/db/schema/projects";
import { tickets as I, ticketFieldValues as IFV, ticketLabels as IL } from "@/db/schema/tickets";
import { ticketTypes as IT } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { lockSprintHistory, recordSprintLeave } from "@/lib/sprints/history";
import { formatTicketKey } from "@/lib/utils";
import { lockProjectHierarchy } from "./locks";
import { projectByKey, ticketByKey } from "./lookup";
import { getByKey, writeEvent } from "./read-model";
import type { TicketDetail, Tx } from "./types";

export type MoveTicketResult = {
  ticket: TicketDetail;
  newKey: string;
  movedCount: number;
  droppedLabels: number;
  droppedCustomFields: number;
};

type TicketRow = typeof I.$inferSelect;

/** The ticket plus its descendant subtree in pre-order (parent first, siblings by rank). One recursive CTE instead of a query per node. */
async function subtreeInOrder(tx: Tx, root: TicketRow): Promise<TicketRow[]> {
  const result = await tx.execute(sql`
    with recursive sub(id, path, ids, depth) as (
      select ${I.id}, ${I.rank}, array[${I.id}], 0 from ${I} where ${I.id} = ${root.id}
      union all
      select child.id, sub.path || '/' || child.rank, sub.ids || child.id, sub.depth + 1
      from sub
      join ${I} child on child.parent_id = sub.id
      where child.deleted_at is null and sub.depth < 20 and not (sub.ids @> array[child.id])
    )
    select id, path from sub order by path
  `);
  const rows = (result as unknown as { rows: { id: string }[] }).rows;
  if (rows.length === 0) return [root];
  const byId = new Map<string, TicketRow>();
  const fetched = await tx
    .select()
    .from(I)
    .where(
      inArray(
        I.id,
        rows.map((row) => row.id),
      ),
    );
  for (const row of fetched) byId.set(row.id, row);
  const ordered: TicketRow[] = [];
  for (const row of rows) {
    const found = byId.get(row.id);
    if (found) ordered.push(found);
  }
  return ordered.length > 0 ? ordered : [root];
}

/**
 * Move an ticket (with its subtask subtree) to another project (A12b). Ticket
 * ids stay stable — links, watchers and history keep pointing at the same
 * rows — while numbers are reallocated in the target project and ranks
 * append after the target's last ticket. Per-project references are remapped
 * by name/key where the target has a match (labels by name, custom fields by
 * key+kind); sprint/release/component are cleared, and unmatched
 * labels/values are dropped and counted in the result. A subtask cannot move
 * on its own: it moves with its parent.
 */
export async function moveTicket(ctx: Ctx, workspaceId: string, key: string, targetProjectKey: string): Promise<MoveTicketResult> {
  const { ticket, project: sourceProject } = await ticketByKey(ctx, workspaceId, key, "ticket:move");
  if (targetProjectKey === sourceProject.key) {
    throw new ValidationError("The ticket is already in that project", { targetProjectKey: "same_project" });
  }
  const targetProject = await projectByKey(ctx, workspaceId, targetProjectKey, "ticket:create");
  const [rootType] = await db
    .select({ parentRule: IT.parentRule })
    .from(IT)
    .where(eq(IT.id, ticket.typeId ?? ""))
    .limit(1);
  if (rootType?.parentRule === "subtask") {
    throw new ValidationError("Subtasks move with their parent — move the parent ticket instead", { parentId: "invalid" });
  }

  const outcome = await db.transaction(async (tx) => {
    for (const projectId of [sourceProject.id, targetProject.id].sort()) await lockProjectHierarchy(tx, projectId);
    const [root] = await tx.select().from(I).where(eq(I.id, ticket.id)).limit(1);
    if (!root) throw new NotFoundError("Ticket not found");
    const ordered = await subtreeInOrder(tx, root);
    await lockSprintHistory(
      tx,
      ordered.map((item) => item.id),
    );

    const targetLabels = await tx.select({ id: L.id, name: L.name }).from(L).where(eq(L.projectId, targetProject.id));
    const labelIdByName = new Map(targetLabels.map((row) => [row.name, row.id]));
    const targetFields = await tx
      .select({ id: PF.id, key: PF.key, kind: PF.kind })
      .from(PF)
      .where(and(eq(PF.projectId, targetProject.id), isNull(PF.archivedAt)));
    const fieldByKeyKind = new Map(targetFields.map((row) => [`${row.key}:${row.kind}`, row.id]));

    const allocated = await one(
      tx
        .update(P)
        .set({ nextTicketNumber: sql`${P.nextTicketNumber} + ${ordered.length}` })
        .where(eq(P.id, targetProject.id))
        .returning({ number: sql<number>`${P.nextTicketNumber} - ${ordered.length}` }),
    );
    if (!allocated) throw new NotFoundError("Target project not found");

    const [lastRank] = await tx
      .select({ rank: I.rank })
      .from(I)
      .where(eq(I.projectId, targetProject.id))
      .orderBy(desc(I.rank), desc(I.id))
      .limit(1);
    let rank = lastRank?.rank ?? null;
    let droppedLabels = 0;
    let droppedCustomFields = 0;

    for (const [index, item] of ordered.entries()) {
      rank = rankBetween(rank, null);
      if (item.sprintId) await recordSprintLeave(tx, item.id);
      await tx
        .update(I)
        .set({
          projectId: targetProject.id,
          number: allocated.number + index,
          rank,
          sprintId: null,
          releaseId: null,
          componentId: null,
          // Only the root's parent stays behind (in the source project).
          parentId: item.id === root.id ? null : item.parentId,
        })
        .where(eq(I.id, item.id));

      // Labels remap by name; unmatched labels drop (counted for the caller).
      const sourceLabels = await tx
        .select({ labelId: IL.labelId, name: L.name })
        .from(IL)
        .innerJoin(L, eq(L.id, IL.labelId))
        .where(eq(IL.ticketId, item.id));
      await tx.delete(IL).where(eq(IL.ticketId, item.id));
      const remappedLabels = sourceLabels.flatMap((row) => {
        const targetId = labelIdByName.get(row.name);
        if (!targetId) {
          droppedLabels += 1;
          return [];
        }
        return [targetId];
      });
      if (remappedLabels.length > 0) {
        await tx.insert(IL).values(remappedLabels.map((labelId) => ({ ticketId: item.id, labelId })));
      }

      // Custom values remap by field key+kind; unmatched values drop.
      const sourceValues = await tx
        .select({ fieldId: IFV.fieldId, value: IFV.value, key: PF.key, kind: PF.kind })
        .from(IFV)
        .innerJoin(PF, eq(PF.id, IFV.fieldId))
        .where(eq(IFV.ticketId, item.id));
      await tx.delete(IFV).where(eq(IFV.ticketId, item.id));
      const remappedValues = sourceValues.flatMap((row) => {
        const targetFieldId = fieldByKeyKind.get(`${row.key}:${row.kind}`);
        if (!targetFieldId) {
          droppedCustomFields += 1;
          return [];
        }
        return [{ ticketId: item.id, fieldId: targetFieldId, value: row.value }];
      });
      if (remappedValues.length > 0) await tx.insert(IFV).values(remappedValues);

      await writeEvent(tx, item.id, ctx.userId, "field_changed", {
        field: "project",
        from: sourceProject.key,
        to: targetProject.key,
      });
    }

    return {
      newKey: formatTicketKey(targetProject.key, allocated.number),
      movedCount: ordered.length,
      droppedLabels,
      droppedCustomFields,
    };
  });

  const detail = await getByKey(ctx, workspaceId, outcome.newKey);
  logger.info({ from: sourceProject.key, to: targetProject.key, ...outcome }, "ticket moved between projects");
  return { ticket: detail, ...outcome };
}
