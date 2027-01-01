import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { workspaces } from "@/db/schema/workspaces";
import { type Ctx, can, type SystemRole } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";

/**
 * Per-user "where was I" memory (D3), stored in `user_settings` so it follows the user across
 * devices. Writes are conditional upserts (a no-op when nothing changed), and every read is
 * re-authorized: a stale, deleted or revoked id resolves to null instead of redirecting into a
 * workspace or project the caller cannot open.
 */

/** Remember the workspace a signed-in user is browsing, keeping any remembered project. */
export async function rememberWorkspace(userId: string, workspaceId: string): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId, lastWorkspaceId: workspaceId })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { lastWorkspaceId: workspaceId },
      setWhere: sql`${userSettings.lastWorkspaceId} is distinct from ${workspaceId}`,
    });
}

/** Remember the project (and its workspace) a signed-in user is browsing. */
export async function rememberProject(userId: string, workspaceId: string, projectId: string): Promise<void> {
  await db
    .insert(userSettings)
    .values({ userId, lastWorkspaceId: workspaceId, lastProjectId: projectId })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { lastWorkspaceId: workspaceId, lastProjectId: projectId },
      setWhere: sql`${userSettings.lastWorkspaceId} is distinct from ${workspaceId} or ${userSettings.lastProjectId} is distinct from ${projectId}`,
    });
}

/**
 * The path a returning user should land on: their last project when it is still reachable,
 * otherwise their last workspace, otherwise null. A remembered project only counts inside the
 * remembered workspace, so switching workspaces never drops the user into an unrelated project.
 */
export async function rememberedPath(ctx: Ctx): Promise<string | null> {
  const [row] = await db
    .select({ lastWorkspaceId: userSettings.lastWorkspaceId, lastProjectId: userSettings.lastProjectId })
    .from(userSettings)
    .where(eq(userSettings.userId, ctx.userId))
    .limit(1);
  if (!row?.lastWorkspaceId) return null;

  if (row.lastProjectId) {
    const [project] = await db
      .select({
        id: projects.id,
        key: projects.key,
        workspaceId: projects.workspaceId,
        slug: workspaces.slug,
        archivedAt: workspaces.archivedAt,
      })
      .from(projects)
      .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
      .where(and(eq(projects.id, row.lastProjectId), eq(projects.workspaceId, row.lastWorkspaceId)))
      .limit(1);
    if (project && !project.archivedAt && can(ctx, "project:view", { workspaceId: project.workspaceId, projectId: project.id })) {
      return `/w/${project.slug}/p/${project.key}`;
    }
  }

  if (!ctx.memberships.has(row.lastWorkspaceId)) return null;
  const [workspace] = await db
    .select({ slug: workspaces.slug, archivedAt: workspaces.archivedAt })
    .from(workspaces)
    .where(eq(workspaces.id, row.lastWorkspaceId))
    .limit(1);
  if (!workspace || workspace.archivedAt) return null;
  return `/w/${workspace.slug}`;
}

/** The last workspace the signed-in user browsed, when they still belong to it; null otherwise. */
export async function lastVisitedWorkspaceId(ctx: Ctx): Promise<string | null> {
  const [row] = await db
    .select({ lastWorkspaceId: userSettings.lastWorkspaceId })
    .from(userSettings)
    .where(eq(userSettings.userId, ctx.userId))
    .limit(1);
  return row?.lastWorkspaceId && ctx.memberships.has(row.lastWorkspaceId) ? row.lastWorkspaceId : null;
}

/**
 * Where a sign-in lands: system admins keep `/admin`, everyone else goes to their remembered
 * project/workspace or the picker. Used by the code and magic-link exchanges.
 */
export async function homePathForUser(userId: string, systemRole: SystemRole): Promise<string> {
  if (systemRole === "admin") return "/admin";
  const ctx = await loadCtxForUser(userId);
  return (await rememberedPath(ctx)) ?? "/w";
}
