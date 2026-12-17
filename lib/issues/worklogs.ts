import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { issueEvents, worklogs } from "@/db/schema/issues";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import { issueByKey } from "./lookup";
import type { AddWorklogInput } from "./schemas";

export type WorklogView = {
  id: string;
  userId: string;
  userName: string;
  userAvatarUrl?: string | null;
  minutes: number;
  startedOn: string;
  comment: string;
  /** The caller logged it or owns the workspace, so the UI may offer delete. */
  canDelete: boolean;
  createdAt: string;
};

type Row = typeof worklogs.$inferSelect & { userName: string; userAvatarKey: string | null };

function toView(ctx: Ctx, workspaceId: string, row: Row): WorklogView {
  return {
    id: row.id,
    userId: row.userId,
    userName: row.userName,
    userAvatarUrl: avatarSrc(row.userId, row.userAvatarKey),
    minutes: row.minutes,
    startedOn: row.startedOn,
    comment: row.comment,
    canDelete: row.userId === ctx.userId || isOwnerIn(ctx, workspaceId),
    createdAt: row.createdAt.toISOString(),
  };
}

const COLUMNS = {
  id: worklogs.id,
  issueId: worklogs.issueId,
  userId: worklogs.userId,
  minutes: worklogs.minutes,
  startedOn: worklogs.startedOn,
  comment: worklogs.comment,
  deletedAt: worklogs.deletedAt,
  createdAt: worklogs.createdAt,
  updatedAt: worklogs.updatedAt,
  userName: users.name,
  userAvatarKey: users.avatarKey,
};

/** Time logged on one issue, newest start date first. */
export async function listWorklogs(ctx: Ctx, workspaceId: string, key: string): Promise<WorklogView[]> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  const rows = await db
    .select(COLUMNS)
    .from(worklogs)
    .innerJoin(users, eq(users.id, worklogs.userId))
    .where(and(eq(worklogs.issueId, issue.id), isNull(worklogs.deletedAt)))
    .orderBy(desc(worklogs.startedOn), desc(worklogs.createdAt))
    .limit(200);
  return rows.map((row) => toView(ctx, workspaceId, row));
}

/** Logs time against an issue and records it in the activity feed. */
export async function addWorklog(ctx: Ctx, input: AddWorklogInput): Promise<WorklogView> {
  if (!Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > 60000) {
    throw new ValidationError("Minutes must be a whole number between 1 and 60000", { minutes: "range" });
  }
  const { issue } = await issueByKey(ctx, input.workspaceId, input.key, "issue:edit");
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(worklogs)
      .values({ issueId: issue.id, userId: ctx.userId, minutes: input.minutes, startedOn: input.startedOn, comment: input.comment })
      .returning();
    if (!created) throw new NotFoundError("Worklog could not be created");
    await tx.insert(issueEvents).values({
      issueId: issue.id,
      actorId: ctx.userId,
      type: "worklog_added",
      payload: { worklogId: created.id, minutes: created.minutes, startedOn: created.startedOn },
    });
    return created;
  });
  const [named] = await db.select({ name: users.name, avatarKey: users.avatarKey }).from(users).where(eq(users.id, ctx.userId)).limit(1);
  return toView(ctx, input.workspaceId, { ...row, userName: named?.name ?? "", userAvatarKey: named?.avatarKey ?? null });
}

/** Soft-deletes one entry. Only its author or a workspace owner may delete it. */
export async function deleteWorklog(ctx: Ctx, workspaceId: string, key: string, worklogId: string): Promise<{ id: string }> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  const [row] = await db
    .select()
    .from(worklogs)
    .where(and(eq(worklogs.id, worklogId), eq(worklogs.issueId, issue.id), isNull(worklogs.deletedAt)))
    .limit(1);
  if (!row) throw new NotFoundError("Worklog not found");
  if (row.userId !== ctx.userId && !isOwnerIn(ctx, workspaceId)) throw new ForbiddenError("Forbidden");
  await db.transaction(async (tx) => {
    await tx.update(worklogs).set({ deletedAt: now() }).where(eq(worklogs.id, row.id));
    await tx.insert(issueEvents).values({
      issueId: issue.id,
      actorId: ctx.userId,
      type: "worklog_removed",
      payload: { worklogId: row.id, minutes: row.minutes },
    });
  });
  return { id: row.id };
}
