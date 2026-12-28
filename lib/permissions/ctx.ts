import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { projectMembers, projects } from "@/db/schema/projects";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { getSession } from "@/lib/auth/session";
import type { Ctx, ProjectRole, WorkspaceRole } from "./can";

/**
 * Builds the request context for a user: their role per workspace, with
 * archived workspaces excluded for everyone (system admins included;
 * restoring one is a system-plane action). Shared by the web session path
 * and the CLI, which has no session.
 */
const loadCtxForUserUncached = async (userId: string, workspaceId?: string): Promise<Ctx> => {
  const [account] = await db
    .select({ systemRole: users.systemRole, deactivatedAt: users.deactivatedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  // Deactivated accounts keep no workspace access through any context
  // builder (automation actors, feeds, integrations): sessions and API
  // tokens are revoked at deactivation time, so this closes the rest.
  if (account?.deactivatedAt) {
    return {
      userId,
      memberships: new Map(),
      // A deactivated admin keeps no system-plane access either.
      systemRole: "user",
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
  }

  // System admins hold no memberships (docs/decisions.md, "System admins
  // never hold memberships"): the system role governs only /admin, so a
  // leftover membership row must not open the tenant plane either. The DB
  // triggers keep the table clean; this is the second guard.
  if (account?.systemRole === "admin") {
    return {
      userId,
      memberships: new Map(),
      systemRole: "admin",
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
  }

  // Archived workspaces must disappear from every query that goes through the
  // context, not just from page/list helpers: server actions and download
  // endpoints authorize with ctx.memberships.
  const rows = await db
    .select({ workspaceId: memberships.workspaceId, role: memberships.role })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(eq(memberships.userId, userId), isNull(workspaces.archivedAt)));

  const map = new Map<string, WorkspaceRole>();
  for (const row of rows) {
    if (row.role === "owner" || row.role === "member") {
      map.set(row.workspaceId, row.role);
    }
  }

  // Per-project roles (Phase 11): the caller's own rows plus every restricted
  // project in their workspaces, so can() can resolve project access without
  // extra queries.
  const workspaceIds = workspaceId ? [workspaceId] : [...map.keys()];
  const projectRoles = new Map<string, ProjectRole>();
  const restrictedProjects = new Set<string>();
  const archivedProjectIds = new Set<string>();
  if (workspaceIds.length > 0) {
    const [ownRows, restrictedRows, archivedRows] = await Promise.all([
      db
        .select({ projectId: projectMembers.projectId, role: projectMembers.role })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .where(and(eq(projectMembers.userId, userId), inArray(projects.workspaceId, workspaceIds))),
      db
        .select({ projectId: projects.id })
        .from(projects)
        .where(and(inArray(projects.workspaceId, workspaceIds), eq(projects.restricted, true))),
      db
        .select({ projectId: projects.id })
        .from(projects)
        .where(and(inArray(projects.workspaceId, workspaceIds), isNotNull(projects.archivedAt))),
    ]);
    for (const row of ownRows) projectRoles.set(row.projectId, row.role);
    for (const row of restrictedRows) restrictedProjects.add(row.projectId);
    for (const row of archivedRows) archivedProjectIds.add(row.projectId);
  }

  return { userId, memberships: map, systemRole: account?.systemRole ?? "user", projectRoles, restrictedProjects, archivedProjectIds };
};

/**
 * Batched context load for fan-out paths (mentions): four queries total for
 * any number of users instead of four per user. System admins and deactivated
 * accounts keep no workspace access, exactly as in loadCtxForUser.
 */
export async function loadCtxForUsers(userIds: string[]): Promise<Map<string, Ctx>> {
  const ids = [...new Set(userIds)];
  const out = new Map<string, Ctx>();
  if (ids.length === 0) return out;

  const accounts = await db
    .select({ id: users.id, systemRole: users.systemRole, deactivatedAt: users.deactivatedAt })
    .from(users)
    .where(inArray(users.id, ids));
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const activeIds: string[] = [];
  for (const id of ids) {
    const account = byId.get(id);
    if (!account || account.deactivatedAt) {
      out.set(id, {
        userId: id,
        memberships: new Map(),
        systemRole: "user",
        projectRoles: new Map(),
        restrictedProjects: new Set(),
        archivedProjectIds: new Set(),
      });
    } else if (account.systemRole === "admin") {
      out.set(id, {
        userId: id,
        memberships: new Map(),
        systemRole: "admin",
        projectRoles: new Map(),
        restrictedProjects: new Set(),
        archivedProjectIds: new Set(),
      });
    } else {
      activeIds.push(id);
    }
  }
  if (activeIds.length === 0) return out;

  const membershipRows = await db
    .select({ userId: memberships.userId, workspaceId: memberships.workspaceId, role: memberships.role })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(inArray(memberships.userId, activeIds), isNull(workspaces.archivedAt)));

  const membershipsByUser = new Map<string, Map<string, WorkspaceRole>>();
  for (const id of activeIds) membershipsByUser.set(id, new Map());
  for (const row of membershipRows) {
    if (row.role === "owner" || row.role === "member") {
      membershipsByUser.get(row.userId)?.set(row.workspaceId, row.role);
    }
  }

  const workspaceIds = [...new Set(membershipRows.map((row) => row.workspaceId))];
  const projectRolesByUser = new Map<string, Map<string, ProjectRole>>();
  const restrictedByUser = new Map<string, Set<string>>();
  const archivedByUser = new Map<string, Set<string>>();
  for (const id of activeIds) {
    projectRolesByUser.set(id, new Map());
    restrictedByUser.set(id, new Set());
    archivedByUser.set(id, new Set());
  }
  if (workspaceIds.length > 0) {
    const [ownRows, restrictedRows, archivedRows] = await Promise.all([
      db
        .select({ userId: projectMembers.userId, projectId: projectMembers.projectId, role: projectMembers.role })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .where(and(inArray(projectMembers.userId, activeIds), inArray(projects.workspaceId, workspaceIds))),
      db
        .select({ workspaceId: projects.workspaceId, projectId: projects.id })
        .from(projects)
        .where(and(inArray(projects.workspaceId, workspaceIds), eq(projects.restricted, true))),
      db
        .select({ workspaceId: projects.workspaceId, projectId: projects.id })
        .from(projects)
        .where(and(inArray(projects.workspaceId, workspaceIds), isNotNull(projects.archivedAt))),
    ]);
    const usersByWorkspace = new Map<string, string[]>();
    for (const [userId, map] of membershipsByUser) {
      for (const workspaceId of map.keys()) {
        const list = usersByWorkspace.get(workspaceId) ?? [];
        list.push(userId);
        usersByWorkspace.set(workspaceId, list);
      }
    }
    for (const row of ownRows) projectRolesByUser.get(row.userId)?.set(row.projectId, row.role);
    for (const row of restrictedRows) {
      for (const userId of usersByWorkspace.get(row.workspaceId) ?? []) {
        restrictedByUser.get(userId)?.add(row.projectId);
      }
    }
    for (const row of archivedRows) {
      for (const userId of usersByWorkspace.get(row.workspaceId) ?? []) {
        archivedByUser.get(userId)?.add(row.projectId);
      }
    }
  }

  for (const id of activeIds) {
    out.set(id, {
      userId: id,
      memberships: membershipsByUser.get(id) ?? new Map(),
      systemRole: byId.get(id)?.systemRole ?? "user",
      projectRoles: projectRolesByUser.get(id) ?? new Map(),
      restrictedProjects: restrictedByUser.get(id) ?? new Set(),
      archivedProjectIds: archivedByUser.get(id) ?? new Set(),
    });
  }
  return out;
}

/**
 * Per-request memoized context load: layouts and pages in the same request
 * share one load instead of re-querying memberships/project roles.
 * `workspaceId` scopes the project-role loads (API tokens pass their sole
 * workspace instead of loading every membership's projects).
 */
export const loadCtxForUser = cache(loadCtxForUserUncached);

/** Loads the session and the user's memberships once per request. */
export async function getCtx(): Promise<Ctx | null> {
  const session = await getSession();
  if (!session || session.mfaPending) return null;
  return loadCtxForUser(session.userId);
}
