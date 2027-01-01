/** How a project's workflows shape its statuses. No permission checks: callers have already authorized. */
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { workflows as W, workflowStatuses as WS } from "@/db/schema/workflows";
import { statuses, ticketTypes } from "@/db/schema/workspaces";
import { mergeStatusOrders } from "./merge-status-orders";
import { workflowIdsFor } from "./workflow-resolve";

const activeStatuses = (workspaceId: string) =>
  db
    .select()
    .from(statuses)
    .where(and(eq(statuses.workspaceId, workspaceId), isNull(statuses.archivedAt)))
    .orderBy(sql`${statuses.rank} ASC NULLS LAST`, asc(statuses.createdAt));

/** Each workflow's status ids in its display order. */
async function orderedStatusIds(workspaceId: string, workflowIds: readonly string[]): Promise<string[][]> {
  const inStatusOrder = (await activeStatuses(workspaceId)).map((row) => row.id);
  const lists: string[][] = [];
  for (const id of workflowIds) {
    const [workflow] = await db
      .select({ isDefault: W.isDefault, legacyTypeId: W.legacyTypeId })
      .from(W)
      .where(and(eq(W.id, id), eq(W.workspaceId, workspaceId)));
    if (!workflow) continue;
    const members = (await db.select({ statusId: WS.statusId }).from(WS).where(eq(WS.workflowId, id)).orderBy(asc(WS.rank))).map(
      (row) => row.statusId,
    );
    const own = members.filter((statusId) => inStatusOrder.includes(statusId));
    const custom = !workflow.isDefault && workflow.legacyTypeId === null;
    lists.push(custom ? own : inStatusOrder.filter((statusId) => own.includes(statusId)));
  }
  return lists;
}

/** The status ids used by any of the project's workflows, in board order. */
export async function projectStatusIds(workspaceId: string, projectId: string): Promise<string[]> {
  const types = await db
    .select({ id: ticketTypes.id })
    .from(ticketTypes)
    .where(and(eq(ticketTypes.workspaceId, workspaceId), isNull(ticketTypes.archivedAt)))
    .orderBy(asc(ticketTypes.rank));
  const byType = await workflowIdsFor(
    db,
    workspaceId,
    projectId,
    types.map((type) => type.id),
  );
  return mergeStatusOrders(await orderedStatusIds(workspaceId, [...new Set(byType.values())]));
}

/**
 * The status a new ticket starts in when none was asked for: the workspace's
 * usual one if the workflow uses it, else the workflow's first to-do status.
 */
export async function startingStatus(
  workspaceId: string,
  projectId: string,
  typeId: string,
  usual: typeof statuses.$inferSelect,
): Promise<typeof statuses.$inferSelect> {
  const id = (await workflowIdsFor(db, workspaceId, projectId, [typeId])).get(typeId);
  const [workflow] = id ? await db.select({ legacyTypeId: W.legacyTypeId }).from(W).where(eq(W.id, id)) : [];
  // Per-type workflows copied from the old rules never moved the starting status.
  if (!id || !workflow || workflow.legacyTypeId !== null) return usual;
  const [order = []] = await orderedStatusIds(workspaceId, [id]);
  if (order.length === 0 || order.includes(usual.id)) return usual;
  const byId = new Map((await activeStatuses(workspaceId)).map((row) => [row.id, row]));
  const own = order.flatMap((statusId) => byId.get(statusId) ?? []);
  return own.find((row) => row.category === "todo") ?? own[0] ?? usual;
}
