import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";

/** Cheap reconciliation for --verify: what the database holds for an imported project. */
export async function verifyJiraImport(workspaceId: string, projectKey: string): Promise<{ tickets: number; comments: number }> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, projectKey)))
    .limit(1);
  if (!project) return { tickets: 0, comments: 0 };
  const [ticketCount] = await db.select({ n: sql<number>`count(*)::int` }).from(tickets).where(eq(tickets.projectId, project.id));
  const [commentCount] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(comments)
    .innerJoin(tickets, eq(tickets.id, comments.ticketId))
    .where(eq(tickets.projectId, project.id));
  return { tickets: ticketCount?.n ?? 0, comments: commentCount?.n ?? 0 };
}
