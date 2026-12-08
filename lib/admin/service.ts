import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { announcements } from "@/db/schema/announcements";
import { recoveryCodes, sessions, users } from "@/db/schema/identity";
import { workspaces } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { type Ctx, isSystemAdmin } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { logAdminAction } from "./audit";

function requireAdmin(ctx: Ctx): void {
  if (!isSystemAdmin(ctx)) throw new ForbiddenError("System admin required");
}

async function workspaceBySlug(slug: string) {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
  if (!workspace) throw new NotFoundError("Workspace not found");
  return workspace;
}

export async function setUserActive(ctx: Ctx, userId: string, active: boolean) {
  requireAdmin(ctx);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new NotFoundError("User not found");
  await db
    .update(users)
    .set({ deactivatedAt: active ? null : now(), updatedAt: now() })
    .where(eq(users.id, userId));
  if (!active)
    await db
      .update(sessions)
      .set({ revokedAt: now() })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  await logAdminAction(ctx, active ? "user:reactivate" : "user:deactivate", "user", userId, { email: user.email });
  return { userId, active };
}

export async function revokeUserSessions(ctx: Ctx, userId: string) {
  requireAdmin(ctx);
  const result = await db
    .update(sessions)
    .set({ revokedAt: now() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  await logAdminAction(ctx, "user:sessions-revoke", "user", userId, { count: result.length });
  return { userId, count: result.length };
}

export async function resetUserTotp(ctx: Ctx, userId: string) {
  requireAdmin(ctx);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new NotFoundError("User not found");
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ totpEnabled: false, totpSecretEnc: null, totpLastUsedStep: null, updatedAt: now() })
      .where(eq(users.id, userId));
    await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId));
  });
  await logAdminAction(ctx, "user:totp-reset", "user", userId, { email: user.email });
  return { userId };
}

export async function setWorkspaceArchived(ctx: Ctx, slug: string, archived: boolean) {
  requireAdmin(ctx);
  const workspace = await workspaceBySlug(slug);
  await db
    .update(workspaces)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(workspaces.id, workspace.id));
  await logAdminAction(ctx, archived ? "workspace:archive" : "workspace:restore", "workspace", workspace.id, { slug });
  return { id: workspace.id, slug, archived };
}

export async function setWorkspaceQuota(ctx: Ctx, slug: string, quotaBytes: number | null) {
  requireAdmin(ctx);
  const workspace = await workspaceBySlug(slug);
  await db.update(workspaces).set({ attachmentQuotaBytes: quotaBytes, updatedAt: now() }).where(eq(workspaces.id, workspace.id));
  await logAdminAction(ctx, "workspace:quota", "workspace", workspace.id, { slug, quotaBytes });
  return { id: workspace.id, slug, quotaBytes };
}

export async function createAnnouncement(
  ctx: Ctx,
  input: { message: string; kind: "info" | "warning" | "maintenance"; endsAt?: string | null },
) {
  requireAdmin(ctx);
  const [row] = await db
    .insert(announcements)
    .values({
      message: input.message,
      kind: input.kind,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      createdBy: ctx.userId,
    })
    .returning();
  await logAdminAction(ctx, "announcement:create", "announcement", row?.id, { kind: input.kind });
  return row;
}

export async function setAnnouncementActive(ctx: Ctx, id: string, active: boolean) {
  requireAdmin(ctx);
  const [row] = await db.update(announcements).set({ active }).where(eq(announcements.id, id)).returning();
  if (!row) throw new NotFoundError("Announcement not found");
  await logAdminAction(ctx, active ? "announcement:activate" : "announcement:deactivate", "announcement", id, {});
  return { id, active };
}
