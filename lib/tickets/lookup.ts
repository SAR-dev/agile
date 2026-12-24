import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { one } from "@/lib/db/one";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { DETAIL } from "./types";

export function splitKey(key: string): { projectKey: string; number: number } {
  const match = /^([A-Z][A-Z0-9]*)-(\d+)$/.exec(key);
  if (!match) throw new NotFoundError("Ticket not found");
  return { projectKey: match[1] ?? "", number: Number(match[2] ?? "0") };
}
export async function projectByKey(ctx: Ctx, workspaceId: string, projectKey: string, action: "ticket:view" | "ticket:create") {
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

export async function ticketByKey(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  action: "ticket:view" | "ticket:edit" | "ticket:delete" | "ticket:move",
) {
  const { projectKey, number } = splitKey(key);
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  const ticket = await one(
    db
      .select(DETAIL)
      .from(I)
      .where(and(eq(I.projectId, project.id), eq(I.number, number), isNull(I.deletedAt)))
      .limit(1),
  );
  if (!ticket) throw new NotFoundError("Ticket not found");
  assertCan(ctx, action, { workspaceId: project.workspaceId, projectId: project.id, ownerId: ticket.reporterId });
  return { ticket, project };
}
