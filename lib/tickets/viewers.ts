import { and, eq, inArray } from "drizzle-orm";
import type { db } from "@/db/index";
import { projectMembers, projects } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";

type Reader = Pick<typeof db, "select">;

/**
 * The subset of `userIds` who can open the project. Open projects
 * (`projects.restricted` off) are visible to every workspace member; restricted
 * ones only to listed users plus workspace owners. Callers validate
 * workspace membership separately. Used so watching never leaks an ticket to
 * someone who cannot view it.
 */
export async function projectViewerIds(reader: Reader, workspaceId: string, projectId: string, userIds: string[]): Promise<string[]> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];
  const [project] = await reader.select({ restricted: projects.restricted }).from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project?.restricted) return ids;
  const listed = await reader.select({ userId: projectMembers.userId }).from(projectMembers).where(eq(projectMembers.projectId, projectId));
  const allowed = new Set(listed.map((row) => row.userId));
  const owners = await reader
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.role, "owner"), inArray(memberships.userId, ids)));
  for (const row of owners) allowed.add(row.userId);
  return ids.filter((id) => allowed.has(id));
}
