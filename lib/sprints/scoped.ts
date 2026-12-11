import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";

export async function projectScoped(ctx: Ctx, workspaceId: string, projectKey: string) {
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, "project:view", { workspaceId, projectId: project.id });
  return project;
}

export async function sprintScoped(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string) {
  const project = await projectScoped(ctx, workspaceId, projectKey);
  const [sprint] = await db
    .select()
    .from(S)
    .where(and(eq(S.id, sprintId), eq(S.projectId, project.id)))
    .limit(1);
  if (!sprint) throw new NotFoundError("Sprint not found");
  return { project, sprint };
}
