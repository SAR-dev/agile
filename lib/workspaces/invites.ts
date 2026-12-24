import { and, count, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import { invites } from "@/db/schema/workspaces";
import { isLocale, type Locale } from "@/i18n/config";
import { newToken, sha256Hex } from "@/lib/auth/crypto";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, type WorkspaceRole } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { DAILY_INVITE_LIMIT, INVITE_TTL_DAYS } from "./constants";
import { getBySlugScoped } from "./service";
import type { InviteRow, SentInvite } from "./types";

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

export async function invite(ctx: Ctx, slug: string, emails: string[], role: WorkspaceRole): Promise<SentInvite[]> {
  const workspace = await getBySlugScoped(ctx, slug);
  assertCan(ctx, "member:invite", { workspaceId: workspace.id });
  const uniqueEmails = [...new Set(emails.map((email) => email.toLowerCase()))];
  if (uniqueEmails.length === 0) throw new ValidationError("At least one email is required", { emails: "required" });

  // System admins hold no memberships, so inviting one would either be
  // refused at acceptance or leave a row the DB triggers reject.
  const adminAccounts = await db
    .select({ email: users.email })
    .from(users)
    .where(and(inArray(users.email, uniqueEmails), eq(users.systemRole, "admin")))
    .limit(uniqueEmails.length);
  if (adminAccounts.length > 0) {
    throw new ValidationError("A system admin can't be invited to a workspace", { emails: "system-admin" });
  }

  const expiresAt = new Date(now().getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const locale = await inviterLocale(ctx.userId);
  return db.transaction(async (tx) => {
    // Daily-limit check inside the transaction under a per-workspace lock,
    // so concurrent invite batches cannot both pass the count.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`invite-limit:${workspace.id}`}))`);
    const [sentToday] = await tx
      .select({ value: count() })
      .from(invites)
      .where(and(eq(invites.workspaceId, workspace.id), gte(invites.createdAt, startOfUtcDay(now()))));
    if ((sentToday?.value ?? 0) + uniqueEmails.length > DAILY_INVITE_LIMIT) {
      throw new RateLimitError("Daily invite limit reached");
    }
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
    .where(
      and(
        eq(invites.id, invite.id),
        isNull(invites.acceptedAt),
        // Never reactivate beside a newer active invite for the same email
        // (the partial unique would surface it as a raw 23505).
        sql`not exists (select 1 from "invites" other where other.workspace_id = ${invite.workspaceId} and other.email = ${invite.email} and other.id <> ${invite.id} and other.accepted_at is null and other.revoked_at is null and other.created_at > ${invite.createdAt})`,
      ),
    )
    .returning();
  if (!updated) {
    const [newer] = await db
      .select({ id: invites.id })
      .from(invites)
      .where(
        and(
          eq(invites.workspaceId, invite.workspaceId),
          eq(invites.email, invite.email),
          isNull(invites.acceptedAt),
          isNull(invites.revokedAt),
          sql`${invites.id} <> ${invite.id}`,
        ),
      )
      .limit(1);
    if (newer) throw new ValidationError("A newer invite is already active for this email", { id: "active_exists" });
    throw new NotFoundError("Invite not found");
  }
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

/** Settled invites (accepted or revoked) with inviter names, for the settings history table. */
export async function listInviteHistory(ctx: Ctx, workspaceId: string) {
  assertCan(ctx, "workspace:manage", { workspaceId });
  return db
    .select({
      id: invites.id,
      email: invites.email,
      role: invites.role,
      acceptedAt: invites.acceptedAt,
      revokedAt: invites.revokedAt,
      expiresAt: invites.expiresAt,
      createdAt: invites.createdAt,
      invitedBy: users.name,
    })
    .from(invites)
    .innerJoin(users, eq(invites.invitedBy, users.id))
    .where(and(eq(invites.workspaceId, workspaceId), or(isNotNull(invites.acceptedAt), isNotNull(invites.revokedAt))))
    .orderBy(desc(invites.createdAt));
}
