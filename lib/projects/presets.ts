import { and, eq } from "drizzle-orm";
import { projectMemberChanges, projectMembers, projects } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import type { ProjectRole } from "@/lib/permissions/can";
import type { Tx } from "@/lib/tickets/types";
import { lockProjectMembers } from "./lock";
import { desiredRowsForPreset, type RolePreset } from "./role-presets";

/**
 * Applies a role preset (E4) to a project inside the caller's transaction.
 * Diffs desired vs current rows so the E3 audit trail records only actual
 * changes, in the same transaction; notifications mirror setProjectMember.
 * The primary-lead pointer follows E1: it survives only while its holder is
 * a listed lead in the final state.
 */
export async function applyPresetRows(
  tx: Tx,
  workspaceId: string,
  project: { id: string; key: string; leadId: string | null },
  preset: RolePreset,
  actorId: string,
): Promise<{ changed: { userId: string; fromRole: ProjectRole | null; toRole: ProjectRole | null }[] }> {
  await lockProjectMembers(tx, project.id);
  const people = await tx
    .select({ id: memberships.userId, role: memberships.role })
    .from(memberships)
    .where(eq(memberships.workspaceId, workspaceId));
  const currentRows = await tx
    .select({ userId: projectMembers.userId, role: projectMembers.role })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, project.id));
  const desired = desiredRowsForPreset(preset, currentRows, people, project.leadId, actorId);
  // Restricted presets need a listed lead.
  if (preset !== "open" && ![...desired.values()].includes("lead")) {
    throw new ValidationError({ key: "presetNeedsLead" }, { preset: "last_lead" });
  }
  await tx
    .update(projects)
    .set({ restricted: preset !== "open" })
    .where(eq(projects.id, project.id));
  const currentById = new Map(currentRows.map((row) => [row.userId, row.role]));
  const changed: { userId: string; fromRole: ProjectRole | null; toRole: ProjectRole | null }[] = [];

  for (const [userId, fromRole] of currentById) {
    const toRole = desired.get(userId) ?? null;
    if (toRole === fromRole) continue;
    if (toRole === null) {
      await tx.delete(projectMembers).where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, userId)));
    } else {
      await tx
        .update(projectMembers)
        .set({ role: toRole })
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, userId)));
    }
    changed.push({ userId, fromRole, toRole });
  }
  for (const [userId, toRole] of desired) {
    if (currentById.has(userId)) continue;
    await tx.insert(projectMembers).values({ projectId: project.id, userId, role: toRole });
    changed.push({ userId, fromRole: null, toRole });
  }

  // E1 mirror of setProjectMember: the pointer clears only when its holder
  // actually loses the lead role here (an already-open project keeps its
  // display pointer untouched).
  if (project.leadId && desired.get(project.leadId) !== "lead" && changed.some((change) => change.userId === project.leadId)) {
    await tx.update(projects).set({ leadId: null }).where(eq(projects.id, project.id));
  }
  for (const change of changed) {
    await tx.insert(projectMemberChanges).values({
      projectId: project.id,
      actorId,
      targetUserId: change.userId,
      fromRole: change.fromRole,
      toRole: change.toRole,
    });
  }
  return { changed };
}

export async function notifyPresetChanges(
  workspaceId: string,
  projectKey: string,
  actorId: string,
  changed: { userId: string; fromRole: ProjectRole | null; toRole: ProjectRole | null }[],
) {
  for (const change of changed) {
    if (change.userId === actorId) continue;
    await notifyUser({
      userId: change.userId,
      workspaceId,
      actorId,
      type: "role_changed",
      payload: { projectKey, targetLabel: projectKey, fromRole: change.fromRole, toRole: change.toRole },
    });
  }
}
