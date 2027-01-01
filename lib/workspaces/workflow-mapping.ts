/**
 * Moves tickets out of statuses a changed workflow no longer uses. This is an
 * owner's reconfiguration, not a ticket move: transition conditions,
 * automations and notifications do not apply, but history records each change.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST, ticketTypes } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { writeEvent } from "@/lib/tickets/read-model";
import type { Tx } from "@/lib/tickets/types";
import { loadWorkflows, workflowIdsFor } from "./workflow-resolve";

/** Old status id → the status its tickets move to. */
export type StatusMapping = Record<string, string>;

export type WorkflowImpact = {
  /** Statuses that still hold tickets the changed workflow cannot keep. */
  stranded: { statusId: string; count: number }[];
  /** Where they can go: active statuses every affected ticket's workflow uses. */
  targetStatusIds: string[];
};

type Effective = Map<string, { workflowId: string; statusIds: ReadonlySet<string> }>;

/** The workflow in force per project and type. */
async function snapshot(tx: Tx, workspaceId: string, projectIds: readonly string[], typeIds: readonly string[]): Promise<Effective> {
  const result: Effective = new Map();
  for (const projectId of projectIds) {
    const ids = await workflowIdsFor(tx, workspaceId, projectId, typeIds);
    const loaded = await loadWorkflows(tx, [...ids.values()]);
    for (const [typeId, workflowId] of ids) {
      const workflow = loaded.get(workflowId);
      if (workflow) result.set(`${projectId}:${typeId}`, { workflowId, statusIds: workflow.statusIds });
    }
  }
  return result;
}

class Preview extends Error {
  constructor(readonly impact: WorkflowImpact) {
    super("preview");
  }
}

/**
 * Runs `change` in a transaction and deals with the tickets it strands.
 * With `dryRun` everything is rolled back and only the impact is returned.
 */
export async function changeWithMapping(options: {
  workspaceId: string;
  actorId: string;
  projectIds: (tx: Tx) => Promise<string[]>;
  change: (tx: Tx) => Promise<void>;
  mapping?: StatusMapping;
  dryRun?: boolean;
}): Promise<WorkflowImpact> {
  const { workspaceId, actorId, mapping = {}, dryRun = false } = options;
  try {
    return await db.transaction(async (tx) => {
      const projectIds = await options.projectIds(tx);
      const typeIds = (await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(eq(ticketTypes.workspaceId, workspaceId))).map(
        (row) => row.id,
      );
      const before = await snapshot(tx, workspaceId, projectIds, typeIds);
      await options.change(tx);
      // A change can bring a project into scope (a first assignment), so read again.
      const after = await snapshot(tx, workspaceId, projectIds, typeIds);

      const rows =
        projectIds.length === 0
          ? []
          : await tx
              .select({ id: I.id, projectId: I.projectId, typeId: I.typeId, statusId: I.statusId })
              .from(I)
              .where(inArray(I.projectId, projectIds))
              .for("update");
      const stranded = rows.flatMap((ticket) => {
        const key = `${ticket.projectId}:${ticket.typeId}`;
        const next = after.get(key);
        const previous = before.get(key);
        if (!next || next.statusIds.has(ticket.statusId)) return [];
        // Already outside an unchanged workflow: not this change's business.
        if (previous?.workflowId === next.workflowId && !previous.statusIds.has(ticket.statusId)) return [];
        return [{ ...ticket, allowed: next.statusIds }];
      });

      const statusRows = await tx.select().from(ST).where(eq(ST.workspaceId, workspaceId)).orderBy(ST.rank);
      const byId = new Map(statusRows.map((row) => [row.id, row]));
      const targets = statusRows.filter((row) => !row.archivedAt && stranded.every((ticket) => ticket.allowed.has(row.id)));
      const counts = new Map<string, number>();
      for (const ticket of stranded) counts.set(ticket.statusId, (counts.get(ticket.statusId) ?? 0) + 1);
      const impact: WorkflowImpact = {
        stranded: [...counts].map(([statusId, count]) => ({ statusId, count })),
        targetStatusIds: stranded.length > 0 ? targets.map((row) => row.id) : [],
      };
      if (dryRun) throw new Preview(impact);

      for (const ticket of stranded) {
        const to = byId.get(mapping[ticket.statusId] ?? "");
        if (!to || to.archivedAt || !ticket.allowed.has(to.id)) {
          throw new ValidationError("Choose a new status for every status that holds tickets", { mapping: "required" });
        }
        const from = byId.get(ticket.statusId);
        // A trigger stamps resolved_at from the new status.
        await tx
          .update(I)
          .set({ statusId: to.id })
          .where(and(eq(I.id, ticket.id), eq(I.projectId, ticket.projectId)));
        await writeEvent(tx, ticket.id, actorId, "status_changed", {
          field: "status",
          from: from?.key ?? "todo",
          to: to.key,
          fromCategory: from?.category ?? "todo",
          toCategory: to.category,
        });
      }
      return impact;
    });
  } catch (error) {
    if (error instanceof Preview) return error.impact;
    throw error;
  }
}
