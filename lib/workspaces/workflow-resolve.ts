/** Reads workflows. No permission checks: callers have already authorized. */
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import type { db } from "@/db/index";
import { workflows as W, workflowAssignments as WA, workflowStatuses as WS, workflowTransitions as WT } from "@/db/schema/workflows";
import type { Tx } from "@/lib/tickets/types";
import type { TransitionConditions, Workflow } from "./workflow-conditions";

type Executor = typeof db | Tx;

export async function loadWorkflows(executor: Executor, ids: readonly string[]): Promise<Map<string, Workflow>> {
  if (ids.length === 0) return new Map();
  const wanted = [...new Set(ids)];
  // Sequential: a transaction has one connection.
  const rows = await executor.select({ id: W.id, legacyTypeId: W.legacyTypeId }).from(W).where(inArray(W.id, wanted));
  const members = await executor.select().from(WS).where(inArray(WS.workflowId, wanted));
  const edges = await executor.select().from(WT).where(inArray(WT.workflowId, wanted)).orderBy(asc(WT.createdAt), asc(WT.id));
  return new Map(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        legacy: row.legacyTypeId !== null,
        statusIds: new Set(members.filter((member) => member.workflowId === row.id).map((member) => member.statusId)),
        edges: edges
          .filter((edge) => edge.workflowId === row.id)
          .map((edge) => ({
            fromStatusId: edge.fromStatusId,
            toStatusId: edge.toStatusId,
            name: edge.name,
            // Written only through the validated workflow services and the migration.
            conditions: edge.conditions as TransitionConditions,
          })),
      },
    ]),
  );
}

/**
 * The workflow id for each ticket type in a project: the assignment for
 * project and type, then the project's, then the workspace default.
 */
export async function workflowIdsFor(
  executor: Executor,
  workspaceId: string,
  projectId: string,
  typeIds: readonly string[],
): Promise<Map<string, string>> {
  const assigned = await executor
    .select({ typeId: WA.typeId, workflowId: WA.workflowId })
    .from(WA)
    .innerJoin(W, eq(W.id, WA.workflowId))
    .where(
      and(
        eq(WA.projectId, projectId),
        eq(W.workspaceId, workspaceId),
        typeIds.length > 0 ? or(isNull(WA.typeId), inArray(WA.typeId, [...typeIds])) : isNull(WA.typeId),
      ),
    );
  const [fallback] = await executor
    .select({ id: W.id })
    .from(W)
    .where(and(eq(W.workspaceId, workspaceId), eq(W.isDefault, true)))
    .limit(1);
  const byType = new Map(assigned.map((row) => [row.typeId, row.workflowId]));
  const result = new Map<string, string>();
  for (const typeId of typeIds) {
    const id = byType.get(typeId) ?? byType.get(null) ?? fallback?.id;
    if (id) result.set(typeId, id);
  }
  return result;
}

export async function resolveWorkflow(executor: Executor, workspaceId: string, projectId: string, typeId: string): Promise<Workflow> {
  const id = (await workflowIdsFor(executor, workspaceId, projectId, [typeId])).get(typeId);
  const workflow = id ? (await loadWorkflows(executor, [id])).get(id) : undefined;
  // Triggers give every workspace a default, so this is a broken database: refuse rather than allow every move.
  if (!workflow) throw new Error(`Workspace ${workspaceId} has no default workflow`);
  return workflow;
}
