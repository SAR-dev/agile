import { and, eq, inArray } from "drizzle-orm";
import type { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { projectMembers } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";

type Reader = Pick<typeof db, "select">;

/**
 * The subset of `userIds` who can open the project. Open projects (no
 * `project_members` rows) are visible to every workspace member; restricted
 * ones only to listed users plus workspace owners and system admins. Callers
 * validate workspace membership separately. Used so watching never leaks an
 * issue to someone who cannot view it.
 */
export async function projectViewerIds(reader: Reader, workspaceId: string, projectId: string, userIds: string[]): Promise<string[]> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return [];
  const listed = await reader.select({ userId: projectMembers.userId }).from(projectMembers).where(eq(projectMembers.projectId, projectId));
  if (listed.length === 0) return ids;
  const allowed = new Set(listed.map((row) => row.userId));
  const owners = await reader
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.role, "owner"), inArray(memberships.userId, ids)));
  for (const row of owners) allowed.add(row.userId);
  const admins = await reader
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.systemRole, "admin"), inArray(users.id, ids)));
  for (const row of admins) allowed.add(row.id);
  return ids.filter((id) => allowed.has(id));
}
