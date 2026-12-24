import { and, eq, inArray, isNull } from "drizzle-orm";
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
      systemRole: account.systemRole ?? "user",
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
  if (workspaceIds.length > 0) {
    const [ownRows, restrictedRows] = await Promise.all([
      db
        .select({ projectId: projectMembers.projectId, role: projectMembers.role })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .where(and(eq(projectMembers.userId, userId), inArray(projects.workspaceId, workspaceIds))),
      // One row per restricted project (not per member row).
      db
        .select({ projectId: projectMembers.projectId })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .where(inArray(projects.workspaceId, workspaceIds))
        .groupBy(projectMembers.projectId),
    ]);
    for (const row of ownRows) projectRoles.set(row.projectId, row.role);
    for (const row of restrictedRows) restrictedProjects.add(row.projectId);
  }

  return { userId, memberships: map, systemRole: account?.systemRole ?? "user", projectRoles, restrictedProjects };
};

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
