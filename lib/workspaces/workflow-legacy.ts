/** Keeps the old per-type grid (`status_transitions`) in force while it still exists. Goes away with that table. */
import { eq } from "drizzle-orm";
import { projects } from "@/db/schema/projects";
import { workflows as W, workflowAssignments as WA, workflowStatuses as WS, workflowTransitions as WT } from "@/db/schema/workflows";
import { statuses, ticketTypes } from "@/db/schema/workspaces";
import type { Tx } from "@/lib/tickets/types";

type Edge = { fromStatusId: string; toStatusId: string; requiredFields: string[] };

/** Mirrors one type's saved rules into its workflow. No rules: the workflow goes, and the type falls back. */
export async function syncTypeWorkflow(tx: Tx, workspaceId: string, typeId: string, edges: Edge[]): Promise<void> {
  if (edges.length === 0) {
    await tx.delete(W).where(eq(W.legacyTypeId, typeId));
    return;
  }
  let [workflow] = await tx.select({ id: W.id }).from(W).where(eq(W.legacyTypeId, typeId));
  if (!workflow) {
    const [type] = await tx.select({ name: ticketTypes.name }).from(ticketTypes).where(eq(ticketTypes.id, typeId));
    [workflow] = await tx
      .insert(W)
      .values({ workspaceId, name: type?.name ?? "Workflow", legacyTypeId: typeId })
      .returning({ id: W.id });
    if (!workflow) throw new Error("Workflow could not be created");
    // Only on creation, so a project that was since given another workflow keeps it.
    const owned = await tx.select({ id: projects.id }).from(projects).where(eq(projects.workspaceId, workspaceId));
    if (owned.length > 0) {
      const workflowId = workflow.id;
      await tx
        .insert(WA)
        .values(owned.map((project) => ({ projectId: project.id, typeId, workflowId })))
        .onConflictDoNothing();
    }
  }
  const workflowId = workflow.id;
  // Transitions cascade with their statuses.
  await tx.delete(WS).where(eq(WS.workflowId, workflowId));
  const ranks = new Map(
    (await tx.select({ id: statuses.id, rank: statuses.rank }).from(statuses).where(eq(statuses.workspaceId, workspaceId))).map((row) => [
      row.id,
      row.rank,
    ]),
  );
  const used = [...new Set(edges.flatMap((edge) => [edge.fromStatusId, edge.toStatusId]))];
  await tx.insert(WS).values(used.map((statusId) => ({ workflowId, statusId, rank: ranks.get(statusId) ?? "a0" })));
  await tx.insert(WT).values(
    edges.map(({ fromStatusId, toStatusId, requiredFields }) => ({
      workflowId,
      fromStatusId,
      toStatusId,
      conditions: requiredFields.length > 0 ? { must: { requiredFields } } : {},
    })),
  );
}
