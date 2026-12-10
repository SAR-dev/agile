import { randomUUID } from "node:crypto";
import { and, count, eq, gte, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { isLocale, type Locale } from "@/i18n/config";
import { logAdminAccess } from "@/lib/admin/audit";
import { newToken, sha256Hex } from "@/lib/auth/crypto";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { revokeAllExcept } from "@/lib/auth/session";
import { NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, isOwnerRole, isSystemAdmin, roleIn, type WorkspaceRole } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { DAILY_INVITE_LIMIT, INVITE_TTL_DAYS } from "./constants";

export type WorkspaceRow = typeof workspaces.$inferSelect;
export type InviteRow = typeof invites.$inferSelect;
export type MemberRow = {
  id: string;
  email: string;
  name: string;
  role: WorkspaceRole;
  joinedAt: Date | null;
};
export type SentInvite = {
  id: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: Date;
  /** The inviter's UI language, also stored on the invite for the email and first sign-in. */
  locale: Locale | null;
  /** Returned once so the caller can send it; only the hash is stored. */
  token: string;
};

/** The inviter's own language, or null when they never chose one. */
async function inviterLocale(userId: string): Promise<Locale | null> {
  const [row] = await db.select({ locale: userSettings.locale }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  return isLocale(row?.locale) ? row.locale : null;
}

function newInviteToken(): { token: string; tokenHash: string } {
  const token = newToken();
  return { token, tokenHash: sha256Hex(token) };
}

function startOfUtcDay(value: Date): Date {
  const start = new Date(value.getTime());
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

export async function listForUser(ctx: Ctx) {
  if (isSystemAdmin(ctx)) {
    const rows = await db
      .select({
        id: workspaces.id,
        slug: workspaces.slug,
        name: workspaces.name,
        iconKey: workspaces.iconKey,
        createdAt: workspaces.createdAt,
      })
      .from(workspaces)
      .orderBy(workspaces.name);
    return rows.map((row) => ({ ...row, role: "owner" as const }));
  }
  return db
    .select({
      id: workspaces.id,
      slug: workspaces.slug,
      name: workspaces.name,
      iconKey: workspaces.iconKey,
      role: memberships.role,
      createdAt: workspaces.createdAt,
    })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(eq(memberships.userId, ctx.userId), isNull(workspaces.archivedAt)))
    .orderBy(workspaces.name);
}

/**
 * First workspace by name for a raw user id. Used before a session is fully
 * established (mid two-factor) where `getCtx()` is deliberately unavailable.
 */
export async function firstWorkspaceForUser(userId: string): Promise<{ slug: string } | null> {
  const [user] = await db.select({ systemRole: users.systemRole }).from(users).where(eq(users.id, userId)).limit(1);
  if (user?.systemRole === "admin") {
    const [row] = await db.select({ slug: workspaces.slug }).from(workspaces).orderBy(workspaces.name).limit(1);
    return row ?? null;
  }
  const [row] = await db
    .select({ slug: workspaces.slug })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
    .where(and(eq(memberships.userId, userId), isNull(workspaces.archivedAt)))
    .orderBy(workspaces.name)
    .limit(1);
  return row ?? null;
}

/** How many owners each workspace has — the profile page refuses to drop the last one. */
export async function ownerCounts(ctx: Ctx, workspaceIds: string[]): Promise<Record<string, number>> {
  // Only count workspaces the caller can actually see, whatever the page passed in.
  const ids = isSystemAdmin(ctx) ? workspaceIds : workspaceIds.filter((id) => ctx.memberships.has(id));
  if (ids.length === 0) return {};
  const rows = await db
    .select({ workspaceId: memberships.workspaceId, total: count() })
    .from(memberships)
    .where(and(inArray(memberships.workspaceId, ids), eq(memberships.role, "owner")))
    .groupBy(memberships.workspaceId);
  const counts: Record<string, number> = {};
  for (const id of ids) counts[id] = 0;
  for (const row of rows) counts[row.workspaceId] = Number(row.total);
  return counts;
}

/** Same rule as `getBySlugScoped`, for callers that already hold the id (the issue sheet). */
export async function getByIdScoped(ctx: Ctx, workspaceId: string): Promise<WorkspaceRow & { role: WorkspaceRole }> {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  if (!workspace || (workspace.archivedAt && !isSystemAdmin(ctx))) throw new NotFoundError("Workspace not found");
  assertCan(ctx, "workspace:view", { workspaceId });
  const role = roleIn(ctx, workspaceId);
  return { ...workspace, role: isOwnerRole(role) ? "owner" : "member" };
}

/** A workspace is only visible to its members; callers must not trust a slug alone. */
export async function getBySlugScoped(ctx: Ctx, slug: string): Promise<WorkspaceRow & { role: WorkspaceRole }> {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.slug, slug)).limit(1);
  if (!workspace || (workspace.archivedAt && !isSystemAdmin(ctx))) throw new NotFoundError("Workspace not found");
  assertCan(ctx, "workspace:view", { workspaceId: workspace.id });
  if (isSystemAdmin(ctx) && !ctx.memberships.has(workspace.id)) {
    await logAdminAccess(ctx, "workspace:view", "workspace", workspace.id, { slug: workspace.slug });
  }
  const role = roleIn(ctx, workspace.id);
  return { ...workspace, role: isOwnerRole(role) ? "owner" : "member" };
}

export async function updateSettings(ctx: Ctx, slug: string, input: { name: string; iconKey?: string | null }) {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "workspace:manage", { workspaceId: workspace.id });
  const [updated] = await db
    .update(workspaces)
    .set({ name: input.name, ...(input.iconKey !== undefined ? { iconKey: input.iconKey } : {}), updatedAt: now() })
    .where(eq(workspaces.id, workspace.id))
    .returning();
  if (!updated) throw new NotFoundError("Workspace not found");
  return updated;
}

export async function listMembers(ctx: Ctx, slug: string): Promise<MemberRow[]> {
  const workspace = await getBySlugScoped(ctx, slug);
  return db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: memberships.role,
      joinedAt: memberships.joinedAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.workspaceId, workspace.id))
    .orderBy(users.name);
}

async function loadMembership(workspaceId: string, userId: string) {
  const [row] = await db
    .select()
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  if (!row) throw new NotFoundError("Member not found");
  return row;
}

async function assertNotLastOwner(workspaceId: string, userId: string, nextRole: WorkspaceRole): Promise<void> {
  if (isOwnerRole(nextRole)) return;
  const owners = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.role, "owner")));
  if (owners.length === 1 && owners[0]?.userId === userId) {
    throw new ValidationError("A workspace must keep at least one owner", { userId: "last owner" });
  }
}

export async function changeRole(ctx: Ctx, slug: string, userId: string, role: WorkspaceRole) {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "member:role", { workspaceId: workspace.id });
  const target = await loadMembership(workspace.id, userId);
  if (target.role === role) return target;
  await assertNotLastOwner(workspace.id, userId, role);
  const [updated] = await db
    .update(memberships)
    .set({ role })
    .where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, userId)))
    .returning();
  if (!updated) throw new NotFoundError("Member not found");
  return updated;
}

export async function leaveWorkspace(ctx: Ctx, slug: string): Promise<{ workspaceId: string }> {
  const workspace = await getBySlugScoped(ctx, slug);
  await loadMembership(workspace.id, ctx.userId);
  await assertNotLastOwner(workspace.id, ctx.userId, "member");
  await db.delete(memberships).where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, ctx.userId)));
  return { workspaceId: workspace.id };
}

export async function removeMember(ctx: Ctx, slug: string, userId: string): Promise<{ userId: string }> {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "member:remove", { workspaceId: workspace.id });
  const target = await loadMembership(workspace.id, userId);
  await assertNotLastOwner(workspace.id, userId, "member");
  await db.delete(memberships).where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, target.userId)));
  // Removing another member has no "current" session to keep. A random id cannot
  // match a real session, so revokeAllExcept revokes every session for that user.
  await revokeAllExcept(target.userId, randomUUID());
  return { userId: target.userId };
}

export async function invite(ctx: Ctx, slug: string, emails: string[], role: WorkspaceRole): Promise<SentInvite[]> {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "member:invite", { workspaceId: workspace.id });
  const uniqueEmails = [...new Set(emails.map((email) => email.toLowerCase()))];
  if (uniqueEmails.length === 0) throw new ValidationError("At least one email is required", { emails: "required" });

  const [sentToday] = await db
    .select({ value: count() })
    .from(invites)
    .where(and(eq(invites.workspaceId, workspace.id), gte(invites.createdAt, startOfUtcDay(now()))));
  const used = sentToday?.value ?? 0;
  if (used + uniqueEmails.length > DAILY_INVITE_LIMIT) {
    throw new RateLimitError("Daily invite limit reached");
  }

  const expiresAt = new Date(now().getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const locale = await inviterLocale(ctx.userId);
  return db.transaction(async (tx) => {
    const result: SentInvite[] = [];
    for (const email of uniqueEmails) {
      await tx
        .update(invites)
        .set({ revokedAt: now() })
        .where(and(eq(invites.workspaceId, workspace.id), eq(invites.email, email), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
      const { token, tokenHash } = newInviteToken();
      const [row] = await tx
        .insert(invites)
        .values({ workspaceId: workspace.id, email, role, tokenHash, invitedBy: ctx.userId, expiresAt, locale })
        .returning();
      if (!row) throw new NotFoundError("Invite could not be created");
      result.push({ id: row.id, email, role, expiresAt, locale, token });
    }
    return result;
  });
}

export async function listInvites(ctx: Ctx, slug: string) {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "member:invite", { workspaceId: workspace.id });
  return db
    .select({
      id: invites.id,
      email: invites.email,
      role: invites.role,
      expiresAt: invites.expiresAt,
      createdAt: invites.createdAt,
    })
    .from(invites)
    .where(and(eq(invites.workspaceId, workspace.id), isNull(invites.acceptedAt), isNull(invites.revokedAt)))
    .orderBy(invites.createdAt);
}

/** Resolve an invite by id and verify the caller belongs to its workspace. */
export async function getInviteScoped(ctx: Ctx, id: string): Promise<InviteRow> {
  const [invite] = await db.select().from(invites).where(eq(invites.id, id)).limit(1);
  if (!invite) throw new NotFoundError("Invite not found");
  assertCan(ctx, "member:invite", { workspaceId: invite.workspaceId });
  return invite;
}

export async function resendInvite(ctx: Ctx, id: string): Promise<SentInvite> {
  const invite = await getInviteScoped(ctx, id);
  if (invite.acceptedAt) throw new ValidationError("Invite was already accepted", { id: "accepted" });
  await checkRateLimit(`invite:resend:${ctx.userId}`, 20, 24 * 60 * 60 * 1000);
  const { token, tokenHash } = newInviteToken();
  const expiresAt = new Date(now().getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const locale = await inviterLocale(ctx.userId);
  const [updated] = await db
    .update(invites)
    .set({ tokenHash, expiresAt, revokedAt: null, locale })
    .where(and(eq(invites.id, invite.id), isNull(invites.acceptedAt)))
    .returning();
  if (!updated) throw new NotFoundError("Invite not found");
  return { id: updated.id, email: updated.email, role: updated.role, expiresAt, locale, token };
}

export async function revokeInvite(ctx: Ctx, id: string): Promise<{ id: string; revokedAt: Date }> {
  const invite = await getInviteScoped(ctx, id);
  if (invite.revokedAt) throw new ValidationError("Invite was already revoked", { id: "revoked" });
  const revokedAt = now();
  const [updated] = await db
    .update(invites)
    .set({ revokedAt })
    .where(and(eq(invites.id, invite.id), isNull(invites.revokedAt)))
    .returning();
  if (!updated) throw new NotFoundError("Invite not found");
  return { id: updated.id, revokedAt };
}
