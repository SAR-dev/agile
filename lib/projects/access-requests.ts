import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projectAccessRequests as AR, projects as P, projectMembers as PM } from "@/db/schema/projects";
import { memberships as M } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import * as projectService from "./service";

/**
 * Request-access flow (E10): a workspace member who is not listed on a
 * restricted project asks; a project lead approves in-app. Approval writes
 * the project-member row in the same transaction as the decision (E3 audit
 * row included) and notifies through the normal role-change path.
 */
export type AccessRequestView = {
  id: string;
  userId: string;
  userName: string;
  message: string | null;
  status: "pending" | "approved" | "declined";
  createdAt: string;
  decidedAt: string | null;
};

/** Loads a project for a would-be requester: workspace membership is enough to ask (existence by deep link is the E10 trade-off). */
export async function projectForAccessRequest(ctx: Ctx, workspaceId: string, projectKey: string) {
  assertCan(ctx, "workspace:view", { workspaceId });
  const project = await one(
    db
      .select()
      .from(P)
      .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey), isNull(P.archivedAt)))
      .limit(1),
  );
  if (!project) throw new NotFoundError("Project not found");
  return project;
}

async function leadRecipientIds(projectId: string, workspaceId: string): Promise<string[]> {
  const [leads, owners] = await Promise.all([
    db
      .select({ userId: PM.userId })
      .from(PM)
      .where(and(eq(PM.projectId, projectId), eq(PM.role, "lead"))),
    db
      .select({ userId: M.userId })
      .from(M)
      .where(and(eq(M.workspaceId, workspaceId), eq(M.role, "owner"))),
  ]);
  return [...new Set([...leads.map((row) => row.userId), ...owners.map((row) => row.userId)])];
}

function toView(row: typeof AR.$inferSelect, names: Map<string, string>): AccessRequestView {
  return {
    id: row.id,
    userId: row.userId,
    userName: names.get(row.userId) ?? "Unknown",
    message: row.message,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
  };
}

/** The caller's pending request for a project, if any (drives the no-access page state). */
export async function myPendingAccessRequest(ctx: Ctx, workspaceId: string, projectKey: string): Promise<AccessRequestView | null> {
  const project = await projectForAccessRequest(ctx, workspaceId, projectKey);
  const [row] = await db
    .select()
    .from(AR)
    .where(and(eq(AR.projectId, project.id), eq(AR.userId, ctx.userId), eq(AR.status, "pending")))
    .limit(1);
  if (!row) return null;
  const [person] = await db.select({ name: U.name }).from(U).where(eq(U.id, row.userId)).limit(1);
  return toView(row, new Map([[row.userId, person?.name ?? "Unknown"]]));
}

export async function requestProjectAccess(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  message?: string | null,
): Promise<AccessRequestView> {
  const project = await projectForAccessRequest(ctx, workspaceId, projectKey);
  const [membership] = await db
    .select({ role: M.role })
    .from(M)
    .where(and(eq(M.workspaceId, workspaceId), eq(M.userId, ctx.userId)))
    .limit(1);
  const rows = await db.select({ userId: PM.userId }).from(PM).where(eq(PM.projectId, project.id));
  if (!project.restricted) {
    throw new ValidationError("This project is open to every workspace member — no request needed", { projectKey: "open_project" });
  }
  if (membership?.role === "owner" || rows.some((row) => row.userId === ctx.userId)) {
    throw new ValidationError("You already have access to this project", { projectKey: "already_listed" });
  }
  const [pending] = await db
    .select()
    .from(AR)
    .where(and(eq(AR.projectId, project.id), eq(AR.userId, ctx.userId), eq(AR.status, "pending")))
    .limit(1);
  if (pending) {
    const [person] = await db.select({ name: U.name }).from(U).where(eq(U.id, pending.userId)).limit(1);
    return toView(pending, new Map([[pending.userId, person?.name ?? "Unknown"]]));
  }
  const trimmed = message?.trim() ? message.trim().slice(0, 500) : null;
  let row: typeof AR.$inferSelect | undefined;
  try {
    [row] = await db.insert(AR).values({ workspaceId, projectId: project.id, userId: ctx.userId, message: trimmed }).returning();
  } catch (error) {
    // Concurrent identical request landed first: return its pending row.
    if (!isUniqueViolation(error)) throw error;
    const [winner] = await db
      .select()
      .from(AR)
      .where(and(eq(AR.projectId, project.id), eq(AR.userId, ctx.userId), eq(AR.status, "pending")))
      .limit(1);
    if (!winner) throw error;
    const [person] = await db.select({ name: U.name }).from(U).where(eq(U.id, winner.userId)).limit(1);
    return toView(winner, new Map([[winner.userId, person?.name ?? "Unknown"]]));
  }
  if (!row) throw new ValidationError("Access request could not be created");
  for (const leadId of await leadRecipientIds(project.id, workspaceId)) {
    if (leadId === ctx.userId) continue;
    await notifyUser({
      userId: leadId,
      workspaceId,
      actorId: ctx.userId,
      type: "access_requested",
      payload: { projectKey: project.key, targetLabel: project.key, message: trimmed ?? undefined },
    });
  }
  const [person] = await db.select({ name: U.name }).from(U).where(eq(U.id, ctx.userId)).limit(1);
  return toView(row, new Map([[ctx.userId, person?.name ?? "Unknown"]]));
}

/** Pending first, then recent decisions (leads/owners only, via project:members). */
export async function listAccessRequests(ctx: Ctx, workspaceId: string, projectKey: string): Promise<AccessRequestView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: project.id });
  const rows = await db
    .select()
    .from(AR)
    .where(and(eq(AR.projectId, project.id), eq(AR.workspaceId, workspaceId)))
    .orderBy(desc(AR.createdAt))
    .limit(50);
  const people = await db
    .select({ id: U.id, name: U.name })
    .from(U)
    .where(inArray(U.id, [...new Set(rows.map((row) => row.userId))]));
  const names = new Map(people.map((person) => [person.id, person.name]));
  return rows
    .map((row) => toView(row, names))
    .sort((a, b) => (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) || b.createdAt.localeCompare(a.createdAt));
}

/** Approves (adds the member + E3 audit) or declines a pending request. Decided requests cannot flip. */
export async function decideAccessRequest(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  requestId: string,
  approve: boolean,
): Promise<AccessRequestView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:members", { workspaceId, projectId: project.id });
  const decidedAt = now();
  const outcome = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(AR)
      .set({ status: approve ? "approved" : "declined", decidedBy: ctx.userId, decidedAt, updatedAt: decidedAt })
      .where(and(eq(AR.id, requestId), eq(AR.projectId, project.id), eq(AR.status, "pending")))
      .returning();
    if (!claimed) {
      const [existing] = await tx
        .select({ id: AR.id })
        .from(AR)
        .where(and(eq(AR.id, requestId), eq(AR.projectId, project.id)))
        .limit(1);
      if (!existing) throw new NotFoundError("Access request not found");
      throw new ValidationError("This request has already been decided", { requestId: "already_decided" });
    }
    let roleChanged = false;
    if (approve) {
      const rows = await tx.select({ userId: PM.userId, role: PM.role }).from(PM).where(eq(PM.projectId, project.id));
      // Open project: the requester already has access, so no row is written.
      // Already-listed users keep their role (never downgrade a lead to member).
      const [current] = await tx.select({ restricted: P.restricted }).from(P).where(eq(P.id, project.id)).limit(1);
      if (current?.restricted && !rows.some((row) => row.userId === claimed.userId)) {
        await tx.insert(PM).values({ projectId: project.id, userId: claimed.userId, role: "member" });
        roleChanged = true;
        await projectService.recordMemberChange(tx, {
          projectId: project.id,
          actorId: ctx.userId,
          targetUserId: claimed.userId,
          fromRole: null,
          toRole: "member",
        });
      }
    }
    return { row: claimed, roleChanged };
  });

  if (approve && outcome.roleChanged) {
    await projectService.notifyMemberRoleChanged({
      workspaceId,
      projectKey: project.key,
      actorId: ctx.userId,
      targetUserId: outcome.row.userId,
      fromRole: null,
      toRole: "member",
    });
  } else if (!approve) {
    await notifyUser({
      userId: outcome.row.userId,
      workspaceId,
      actorId: ctx.userId,
      type: "access_decided",
      payload: { projectKey: project.key, targetLabel: project.key },
    });
  }
  const [person] = await db.select({ name: U.name }).from(U).where(eq(U.id, outcome.row.userId)).limit(1);
  return toView(outcome.row, new Map([[outcome.row.userId, person?.name ?? "Unknown"]]));
}
