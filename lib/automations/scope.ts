import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { type Ctx, can } from "@/lib/permissions/can";

/** A project rule runs only for its project's tickets; a rule without a project runs everywhere. */
export async function rulesForTicket<R extends { projectId?: string | null }>(
  workspaceId: string,
  detail: { projectKey: string },
  rules: R[],
): Promise<R[]> {
  if (!rules.some((rule) => rule.projectId)) return rules;
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, detail.projectKey)))
    .limit(1);
  return rules.filter((rule) => !rule.projectId || rule.projectId === project?.id);
}

/**
 * Project ids in this workspace where the caller may manage automations.
 * `null` means all projects (workspace owner); `[]` means read-only.
 */
export async function managedProjectIds(ctx: Ctx, workspaceId: string): Promise<string[] | null> {
  if (can(ctx, "workspace:manage", { workspaceId })) return null;
  if (!ctx.memberships.has(workspaceId)) return [];
  const rows = await db.select({ id: P.id }).from(P).where(eq(P.workspaceId, workspaceId));
  return rows.filter((row) => can(ctx, "automation:manage", { workspaceId, projectId: row.id })).map((row) => row.id);
}
