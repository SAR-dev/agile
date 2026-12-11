import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projectMemberChanges, projectMembers, projects } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, type ProjectRole } from "@/lib/permissions/can";
import * as projectService from "./service";

export type ProjectMemberView = { userId: string; name: string; email: string; role: ProjectRole };

export type ProjectMemberChangeView = {
  id: string;
  targetUserId: string;
  targetName: string;
  actorName: string;
  fromRole: ProjectRole | null;
  toRole: ProjectRole | null;
  createdAt: string;
};

/** Listed members of one project (empty = unrestricted legacy behaviour). */
export async function listProjectMembers(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ProjectMemberView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const rows = await db
    .select({ userId: projectMembers.userId, role: projectMembers.role, name: U.name, email: U.email })
    .from(projectMembers)
    .innerJoin(U, eq(U.id, projectMembers.userId))
    .where(eq(projectMembers.projectId, project.id))
    .orderBy(asc(U.name));
  return rows.map((row) => ({ userId: row.userId, name: row.name, email: row.email, role: row.role }));
}

/**
 * Sets (or with `role: null`, clears) one user's project role. Only project
 * leads (or workspace owners, who are implicit leads) may do this. Adding
 * the first row restricts the project to listed users (Phase 11 semantics).
 *
 * E1/E2 invariants, enforced in the same transaction as the role change:
 * demoting or removing the primary lead (`projects.lead_id`) clears the
 * primary-lead pointer, and a restricted project (rows remain afterwards)
 * can never be left without a listed lead.
 */
export async function setProjectMember(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  input: { userId: string; role: ProjectRole | null },
): Promise<{ userId: string; role: ProjectRole | null }> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: project.id });
  const [member] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, input.userId)))
    .limit(1);
  if (!member) throw new ValidationError("User is not a workspace member", { userId: "invalid" });

  const change = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ userId: projectMembers.userId, role: projectMembers.role })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, project.id));
    const current = rows.find((row) => row.userId === input.userId);
    const fromRole = current?.role ?? null;
    if (current?.role === "lead" && input.role !== "lead") {
      const remainingRows = rows.length - (input.role === null ? 1 : 0);
      const remainingLeads = rows.filter((row) => row.role === "lead").length - 1;
      if (remainingRows > 0 && remainingLeads === 0) {
        throw new ValidationError("A restricted project needs at least one lead", { role: "last_lead" });
      }
    }

    if (input.role === null) {
      await tx.delete(projectMembers).where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, input.userId)));
    } else {
      await tx
        .insert(projectMembers)
        .values({ projectId: project.id, userId: input.userId, role: input.role })
        .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role: input.role } });
    }

    // The primary lead must hold the lead role (E1): demote/remove clears the pointer.
    if (project.leadId === input.userId && input.role !== "lead") {
      await tx.update(projects).set({ leadId: null }).where(eq(projects.id, project.id));
    }

    // Audit trail (E3): only actual changes, in the same transaction.
    if (fromRole !== input.role) {
      await projectService.recordMemberChange(tx, {
        projectId: project.id,
        actorId: ctx.userId,
        targetUserId: input.userId,
        fromRole,
        toRole: input.role,
      });
      return { fromRole, toRole: input.role };
    }
    return null;
  });
  if (change) {
    await projectService.notifyMemberRoleChanged({
      workspaceId,
      projectKey: project.key,
      actorId: ctx.userId,
      targetUserId: input.userId,
      fromRole: change.fromRole,
      toRole: change.toRole,
    });
  }
  return { userId: input.userId, role: input.role };
}

/** Recent role changes for the project-settings audit surface (leads/owners only). */
export async function listMemberChanges(ctx: Ctx, workspaceId: string, projectKey: string, limit = 10): Promise<ProjectMemberChangeView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: project.id });
  const rows = await db
    .select()
    .from(projectMemberChanges)
    .where(eq(projectMemberChanges.projectId, project.id))
    .orderBy(desc(projectMemberChanges.createdAt), desc(projectMemberChanges.id))
    .limit(Math.min(Math.max(limit, 1), 50));
  if (rows.length === 0) return [];
  const userIds = [...new Set(rows.flatMap((row) => [row.actorId, row.targetUserId]))];
  const people = await db.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, userIds));
  const names = new Map(people.map((person) => [person.id, person.name]));
  return rows.map((row) => ({
    id: row.id,
    targetUserId: row.targetUserId,
    targetName: names.get(row.targetUserId) ?? "Unknown",
    actorName: names.get(row.actorId) ?? "Unknown",
    fromRole: row.fromRole,
    toRole: row.toRole,
    createdAt: row.createdAt.toISOString(),
  }));
}
