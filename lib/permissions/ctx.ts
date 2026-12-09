import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { getSession } from "@/lib/auth/session";
import type { Ctx, WorkspaceRole } from "./can";

/**
 * Builds the request context for a user: their role per workspace, with
 * archived workspaces excluded unless they are a system admin. Shared by the
 * web session path and the CLI, which has no session.
 */
export async function loadCtxForUser(userId: string): Promise<Ctx> {
  const [account] = await db.select({ systemRole: users.systemRole }).from(users).where(eq(users.id, userId)).limit(1);
  const isAdmin = account?.systemRole === "admin";

  // Archived workspaces must disappear from every query that goes through the
  // context, not just from page/list helpers: server actions and download
  // endpoints authorize with ctx.memberships. System admins keep all rows;
  // their privileged access is handled by can()/getBySlugScoped() and audited.
  const rows = await db
    .select({ workspaceId: memberships.workspaceId, role: memberships.role })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(isAdmin ? eq(memberships.userId, userId) : and(eq(memberships.userId, userId), isNull(workspaces.archivedAt)));

  const map = new Map<string, WorkspaceRole>();
  for (const row of rows) {
    if (row.role === "owner" || row.role === "member") {
      map.set(row.workspaceId, row.role);
    }
  }
  return { userId, memberships: map, systemRole: account?.systemRole ?? "user" };
}

/** Loads the session and the user's memberships once per request. */
export async function getCtx(): Promise<Ctx | null> {
  const session = await getSession();
  if (!session || session.mfaPending) return null;
  return loadCtxForUser(session.userId);
}
