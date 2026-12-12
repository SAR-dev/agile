import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { one } from "@/lib/db/one";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { DETAIL } from "./types";

export function splitKey(key: string): { projectKey: string; number: number } {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key);
  if (!match) throw new NotFoundError("Issue not found");
  return { projectKey: match[1] ?? "", number: Number(match[2] ?? "0") };
}
export async function projectByKey(ctx: Ctx, workspaceId: string, projectKey: string, action: "issue:view" | "issue:create") {
  const project = await one(
    db
      .select()
      .from(P)
      .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)))
      .limit(1),
  );
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId, projectId: project.id });
  return project;
}

export async function issueByKey(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  action: "issue:view" | "issue:edit" | "issue:delete" | "issue:move",
) {
  const { projectKey, number } = splitKey(key);
  const project = await projectByKey(ctx, workspaceId, projectKey, "issue:view");
  const issue = await one(
    db
      .select(DETAIL)
      .from(I)
      .where(and(eq(I.projectId, project.id), eq(I.number, number), isNull(I.deletedAt)))
      .limit(1),
  );
  if (!issue) throw new NotFoundError("Issue not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId, projectId: project.id, ownerId: issue.reporterId });
  return { issue, project };
}
