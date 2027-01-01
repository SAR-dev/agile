/** Which moves a project's screens should offer this viewer, worked out from its workflows. */
import { asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { statuses, ticketTypes } from "@/db/schema/workspaces";
import { assertCan, type Ctx, effectiveProjectRole, isOwnerIn } from "@/lib/permissions/can";
import type { TransitionRule } from "./transition-rules";
import { pickTransition, type TransitionActor } from "./workflow-conditions";
import { loadWorkflows, workflowIdsFor } from "./workflow-resolve";

/** Whether the viewer holds one of the roles that do not depend on the ticket. */
export function viewerHolds(
  ctx: Ctx,
  project: { workspaceId: string; id: string; leadId: string | null },
  who: readonly TransitionActor[],
) {
  return (
    (who.includes("owner") && isOwnerIn(ctx, project.workspaceId)) ||
    (who.includes("lead") &&
      (project.leadId === ctx.userId || effectiveProjectRole(ctx, { workspaceId: project.workspaceId, projectId: project.id }) === "lead"))
  );
}

/**
 * Rules for the ticket types whose moves are restricted here; a type that may
 * move anywhere has none. The server stays the authority.
 */
export async function listTransitionRules(ctx: Ctx, workspaceId: string, projectId: string): Promise<TransitionRule[]> {
  assertCan(ctx, "project:view", { workspaceId, projectId });
  const [project] = await db.select({ leadId: projects.leadId }).from(projects).where(eq(projects.id, projectId));
  const types = await db
    .select({ id: ticketTypes.id, key: ticketTypes.key })
    .from(ticketTypes)
    .where(eq(ticketTypes.workspaceId, workspaceId));
  const all = await db
    .select({ id: statuses.id, key: statuses.key, archivedAt: statuses.archivedAt })
    .from(statuses)
    .where(eq(statuses.workspaceId, workspaceId))
    .orderBy(asc(statuses.rank));
  const ids = await workflowIdsFor(
    db,
    workspaceId,
    projectId,
    types.map((type) => type.id),
  );
  const workflows = await loadWorkflows(db, [...ids.values()]);
  const scope = { workspaceId, id: projectId, leadId: project?.leadId ?? null };

  return types.flatMap((type) => {
    const workflow = workflows.get(ids.get(type.id) ?? "");
    if (!workflow) return [];
    const rules: TransitionRule[] = [];
    let restricted = false;
    for (const from of all) {
      for (const to of all) {
        if (from.id === to.id || to.archivedAt) continue;
        const edge = pickTransition(workflow, from.id, to.id);
        if (!edge) {
          restricted = true;
          continue;
        }
        const rule: TransitionRule = { typeKey: type.key, fromKey: from.key, toKey: to.key };
        const who = edge.conditions.who ?? [];
        if (who.length > 0 && !viewerHolds(ctx, scope, who)) {
          restricted = true;
          rule.limit = { userId: ctx.userId, assignee: who.includes("assignee"), reporter: who.includes("reporter") };
        }
        rules.push(rule);
      }
    }
    if (!restricted) return [];
    // A type with no moves at all still needs a row, or it would read as unrestricted.
    return rules.length > 0 ? rules : [{ typeKey: type.key, fromKey: "", toKey: "" }];
  });
}
