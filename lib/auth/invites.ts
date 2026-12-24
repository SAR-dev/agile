import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { sessions, userSettings, users } from "@/db/schema/identity";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { isLocale } from "@/i18n/config";
import { sha256Hex } from "@/lib/auth/crypto";
import { newSessionValues } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { now } from "@/lib/time";

export type PendingInvite = {
  email: string;
  workspaceId: string;
  workspaceName: string;
  inviterName: string;
  role: "owner" | "member";
};

/** Only a valid, unused, unexpired invite is visible. The email is never changed by the client. */
export async function getPendingInvite(token: string): Promise<PendingInvite | null> {
  const [row] = await db
    .select({
      email: invites.email,
      workspaceId: invites.workspaceId,
      workspaceName: workspaces.name,
      inviterName: users.name,
      role: invites.role,
    })
    .from(invites)
    .innerJoin(workspaces, eq(invites.workspaceId, workspaces.id))
    .innerJoin(users, eq(invites.invitedBy, users.id))
    .where(
      and(eq(invites.tokenHash, sha256Hex(token)), isNull(invites.revokedAt), isNull(invites.acceptedAt), gt(invites.expiresAt, now())),
    )
    .limit(1);
  return row ?? null;
}

/**
 * One transaction: validate, create or find the user, add the membership,
 * accept the invite and create the session. Any failure rolls back all of it.
 * `sessionToken` is additive so the route can set the HttpOnly cookie.
 */
export async function acceptInvite(
  token: string,
  name: string,
): Promise<{ userId: string; workspaceId: string; sessionToken: string; mfaPending: boolean }> {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 80) throw new ValidationError("Enter your name (1-80 characters).", { name: "Required" });

  return db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, sha256Hex(token)))
      .for("update")
      .limit(1);
    if (!invite || invite.revokedAt || invite.acceptedAt || invite.expiresAt.getTime() <= now().getTime()) {
      throw new NotFoundError("Invite not found");
    }

    const email = invite.email.toLowerCase();
    const [existing] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing?.deactivatedAt) throw new ForbiddenError("This account is deactivated");
    // A system admin never joins a workspace: refusing here also covers
    // invites issued before the guard existed (bootstrap CLI, older releases).
    if (existing?.systemRole === "admin") throw new ForbiddenError("A system admin can't join a workspace");

    let userId = existing?.id;
    if (!userId) {
      const [created] = await tx.insert(users).values({ email, name: trimmed }).returning({ id: users.id });
      if (!created) throw new Error("Could not create user");
      userId = created.id;
    }

    const [membership] = await tx
      .select({ userId: memberships.userId, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, invite.workspaceId), eq(memberships.userId, userId)))
      .limit(1);

    // Setup invites (admin UI / CLI create-workspace) pre-create the owner user with an owner
    // membership before the person has ever signed in. Claiming that account completes the same
    // acceptance instead of failing as a duplicate member. A genuine existing member — other
    // memberships, or sessions from having signed in — still rejects and rolls back.
    let claimingSetup = false;
    if (membership) {
      if (invite.role === "owner" && membership.role === "owner" && existing) {
        const [other] = await tx
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(and(eq(memberships.userId, userId), ne(memberships.workspaceId, invite.workspaceId)))
          .limit(1);
        const [priorSession] = await tx.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId)).limit(1);
        claimingSetup = !other && !priorSession;
        if (claimingSetup && existing.name !== trimmed) {
          await tx.update(users).set({ name: trimmed, updatedAt: now() }).where(eq(users.id, userId));
        }
      }
      if (!claimingSetup) throw new ValidationError("Already a member of this workspace");
    } else {
      await tx.insert(memberships).values({
        workspaceId: invite.workspaceId,
        userId,
        role: invite.role,
        invitedBy: invite.invitedBy,
        joinedAt: now(),
      });
    }

    // The inviter's language is only a starting point: a person who already
    // chose one keeps it, and a missing setting adopts the invite's value.
    if (isLocale(invite.locale)) {
      await tx
        .insert(userSettings)
        .values({ userId, locale: invite.locale })
        .onConflictDoUpdate({
          target: userSettings.userId,
          set: { locale: sql`coalesce(${userSettings.locale}, excluded.locale)` },
        });
    }

    const accepted = await tx
      .update(invites)
      .set({ acceptedAt: now(), acceptedBy: userId })
      .where(and(eq(invites.id, invite.id), isNull(invites.acceptedAt), isNull(invites.revokedAt)))
      .returning({ id: invites.id });
    if (accepted.length === 0) throw new NotFoundError("Invite not found");

    // An existing user who has 2FA enabled gets a pending session, never a
    // verified one: accepting an invite link must not bypass the second
    // factor (the client routes pending sessions to /login/2fa).
    const mfaPending = Boolean(existing?.totpEnabled);
    const { token: sessionToken, values } = newSessionValues(userId, { mfaPending });
    await tx.insert(sessions).values(values);

    return { userId, workspaceId: invite.workspaceId, sessionToken, mfaPending };
  });
}
