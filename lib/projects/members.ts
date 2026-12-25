import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projectMemberChanges, projectMembers, projects } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, type ProjectRole } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { lockProjectMembers } from "./lock";
import * as projectService from "./service";

export type ProjectMemberView = { userId: string; name: string; email: string; role: ProjectRole };

/** One row of a bulk member operation (E9); `message` is a stable code the client localizes. */
export type BulkMemberResult = {
  email: string;
  userId: string | null;
  status: "success" | "failed" | "skipped";
  message: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Bulk-add existing workspace members by email (E9). Unknown or malformed
 * addresses are reported per row and NEVER invited implicitly (invitation-only
 * rule); each row goes through `setProjectMember`, so permissions, the E2
 * last-lead guard, the E3 audit trail and notifications all apply unchanged.
 * Duplicates within the batch are skipped after the first occurrence.
 */
export async function bulkSetProjectMembers(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  entries: readonly { email: string; role: ProjectRole }[],
): Promise<BulkMemberResult[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: project.id });

  const seen = new Set<string>();
  const results: BulkMemberResult[] = [];
  for (const entry of entries) {
    const email = entry.email.trim().toLowerCase();
    if (seen.has(email)) {
      results.push({ email, userId: null, status: "skipped", message: "duplicate" });
      continue;
    }
    seen.add(email);
    if (!EMAIL_RE.test(email)) {
      results.push({ email, userId: null, status: "failed", message: "invalid_email" });
      continue;
    }
    const [person] = await db
      .select({ id: U.id, deactivatedAt: U.deactivatedAt })
      .from(U)
      .innerJoin(memberships, eq(memberships.userId, U.id))
      .where(and(eq(memberships.workspaceId, workspaceId), sql`lower(${U.email}) = ${email}`))
      .limit(1);
    if (!person) {
      results.push({ email, userId: null, status: "failed", message: "unknown_email" });
      continue;
    }
    if (person.deactivatedAt) {
      results.push({ email, userId: person.id, status: "failed", message: "deactivated" });
      continue;
    }
    try {
      const [existing] = await db
        .select({ role: projectMembers.role })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, person.id)))
        .limit(1);
      if (existing?.role === entry.role) {
        results.push({ email, userId: person.id, status: "skipped", message: "already" });
        continue;
      }
      await setProjectMember(ctx, workspaceId, projectKey, { userId: person.id, role: entry.role });
      results.push({ email, userId: person.id, status: "success", message: "applied" });
    } catch (error) {
      results.push({ email, userId: person.id, status: "failed", message: error instanceof Error ? error.message : "failed" });
    }
  }
  return results;
}

/**
 * Copy another project's listed team into this one (E9): union semantics —
 * source members are added with their source roles, target-only members stay.
 * Reuses the per-row executor, so results, audit rows and notifications match
 * a manual bulk add.
 */
export async function copyProjectTeam(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  fromProjectKey: string,
): Promise<BulkMemberResult[]> {
  if (fromProjectKey === projectKey) {
    throw new ValidationError("Copy a team from a different project", { fromProjectKey: "same_project" });
  }
  const source = await projectService.getScoped(ctx, workspaceId, fromProjectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: source.id });
  const team = await listProjectMembers(ctx, workspaceId, fromProjectKey);
  return bulkSetProjectMembers(
    ctx,
    workspaceId,
    projectKey,
    team.map((member) => ({ email: member.email, role: member.role })),
  );
}

export type ProjectMemberChangeView = {
  id: string;
  targetUserId: string;
  targetName: string;
  actorName: string;
  fromRole: ProjectRole | null;
  toRole: ProjectRole | null;
  createdAt: string;
};

/** Listed members of one project, with their roles. */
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
 * leads (or workspace owners, who are implicit leads) may do this. Adding or
 * removing rows never changes who else can open the project; only
 * `setProjectRestricted` and the role presets do that.
 *
 * E1/E2 invariants, enforced in the same transaction as the role change:
 * demoting or removing the primary lead (`projects.lead_id`) clears the
 * primary-lead pointer, and a restricted project can never be left without a
 * listed lead.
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
    // Serialize role changes per project: the last-lead check below reads
    // then writes, and without the lock two concurrent demotions of the
    // last two leads could both pass and leave zero leads.
    await lockProjectMembers(tx, project.id);
    const [fresh] = await tx.select({ restricted: projects.restricted }).from(projects).where(eq(projects.id, project.id)).limit(1);
    const rows = await tx
      .select({ userId: projectMembers.userId, role: projectMembers.role })
      .from(projectMembers)
      .where(eq(projectMembers.projectId, project.id));
    const current = rows.find((row) => row.userId === input.userId);
    const fromRole = current?.role ?? null;
    if (current?.role === "lead" && input.role !== "lead") {
      const remainingLeads = rows.filter((row) => row.role === "lead").length - 1;
      if (fresh?.restricted && remainingLeads === 0) {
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

/**
 * The explicit access switch. Turning it on limits the project to listed users
 * (plus workspace owners) and needs a listed lead; turning it off opens it to
 * every workspace member and keeps the listed roles.
 */
export async function setProjectRestricted(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  restricted: boolean,
): Promise<{ restricted: boolean }> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: project.id });
  await db.transaction(async (tx) => {
    await lockProjectMembers(tx, project.id);
    if (restricted) {
      const [lead] = await tx
        .select({ userId: projectMembers.userId })
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.role, "lead")))
        .limit(1);
      if (!lead) throw new ValidationError({ key: "presetNeedsLead" }, { restricted: "last_lead" });
    }
    await tx.update(projects).set({ restricted, updatedAt: now() }).where(eq(projects.id, project.id));
  });
  return { restricted };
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
