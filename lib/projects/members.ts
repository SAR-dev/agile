import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projectMembers } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, type ProjectRole } from "@/lib/permissions/can";
import * as projectService from "./service";

export type ProjectMemberView = { userId: string; name: string; email: string; role: ProjectRole };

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

  if (input.role === null) {
    await db.delete(projectMembers).where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, input.userId)));
    return { userId: input.userId, role: null };
  }
  await db
    .insert(projectMembers)
    .values({ projectId: project.id, userId: input.userId, role: input.role })
    .onConflictDoUpdate({ target: [projectMembers.projectId, projectMembers.userId], set: { role: input.role } });
  return { userId: input.userId, role: input.role };
}
