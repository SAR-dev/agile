import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { projectMembers, projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { statuses } from "@/db/schema/workspaces";
import { recordMemberChange } from "@/lib/projects/service";
import { writeEvent } from "@/lib/tickets/read-model";
import type { Tx } from "@/lib/tickets/types";

/**
 * The audited half of leaving a workspace: project role removals and unassigned
 * open tickets, with the person who caused them. Call before deleting the
 * membership; the `memberships_revoke_access` trigger then removes every
 * remaining grant, watch and token for all removal paths (including the CLI).
 * Done tickets keep their assignee as history.
 */
export async function recordDeparture(tx: Tx, workspaceId: string, userId: string, actorId: string): Promise<void> {
  const roles = await tx
    .select({ projectId: projectMembers.projectId, role: projectMembers.role })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .where(and(eq(projects.workspaceId, workspaceId), eq(projectMembers.userId, userId)));
  for (const row of roles) {
    await recordMemberChange(tx, { projectId: row.projectId, actorId, targetUserId: userId, fromRole: row.role, toRole: null });
  }

  const open = await tx
    .select({ id: tickets.id })
    .from(tickets)
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .innerJoin(statuses, eq(statuses.id, tickets.statusId))
    .where(
      and(eq(projects.workspaceId, workspaceId), eq(tickets.assigneeId, userId), isNull(tickets.deletedAt), ne(statuses.category, "done")),
    );
  if (open.length === 0) return;
  await tx
    .update(tickets)
    .set({ assigneeId: null, updatedAt: new Date() })
    .where(
      inArray(
        tickets.id,
        open.map((ticket) => ticket.id),
      ),
    );
  for (const ticket of open) {
    await writeEvent(tx, ticket.id, actorId, "field_changed", { field: "assigneeId", from: userId, to: null });
  }
}
