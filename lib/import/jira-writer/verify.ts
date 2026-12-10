import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";

/** Cheap reconciliation for --verify: what the database holds for an imported project. */
export async function verifyJiraImport(workspaceId: string, projectKey: string): Promise<{ issues: number; comments: number }> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, projectKey)))
    .limit(1);
  if (!project) return { issues: 0, comments: 0 };
  const [issueCount] = await db.select({ n: sql<number>`count(*)::int` }).from(issues).where(eq(issues.projectId, project.id));
  const [commentCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(comments)
    .innerJoin(issues, eq(issues.id, comments.issueId))
    .where(eq(issues.projectId, project.id));
  return { issues: issueCount?.n ?? 0, comments: commentCount?.n ?? 0 };
}
