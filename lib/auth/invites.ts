import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { sessions, userSettings, users } from "@/db/schema/identity";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { isLocale } from "@/i18n/config";
import { sha256Hex } from "@/lib/auth/crypto";
import { newSessionValues } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { now } from "@/lib/time";

/** The invited email already has an account: its holder must sign in first. */
export class SignInRequiredError extends ForbiddenError {}

type Executor = Pick<typeof db, "select">;

/**
 * Setup invites (admin UI / CLI create-workspace) pre-create the owner with an
 * owner membership before that person has ever signed in. Only such an untouched
 * account may be claimed with the invite link alone: one workspace, no session,
 * no sign-in and no second factor.
 */
async function isUnclaimedSetupAccount(
  executor: Executor,
  account: { id: string; lastLoginAt: Date | null; totpEnabled: boolean; oidcSubject: string | null },
  invite: { workspaceId: string; role: "owner" | "member"; setup: boolean },
): Promise<boolean> {
  if (!invite.setup || invite.role !== "owner" || account.lastLoginAt || account.totpEnabled || account.oidcSubject) return false;
  const [membership] = await executor
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, invite.workspaceId), eq(memberships.userId, account.id)))
    .limit(1);
  if (membership?.role !== "owner") return false;
  const [other] = await executor
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.userId, account.id), ne(memberships.workspaceId, invite.workspaceId)))
    .limit(1);
  const [priorSession] = await executor.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, account.id)).limit(1);
  return !other && !priorSession;
}

/**
 * What the invite page should offer: `join` creates (or claims) an account,
 * `confirm` adds the signed-in account, `signIn` asks the invitee to sign in.
 */
export async function inviteStep(
  invite: Pick<PendingInvite, "email" | "workspaceId" | "role" | "setup">,
  signedInUserId?: string,
): Promise<"join" | "confirm" | "signIn"> {
  const [account] = await db.select().from(users).where(eq(users.email, invite.email.toLowerCase())).limit(1);
  if (!account) return "join";
  if (account.id === signedInUserId) return "confirm";
  return (await isUnclaimedSetupAccount(db, account, invite)) ? "join" : "signIn";
}

export type PendingInvite = {
  email: string;
  workspaceId: string;
  workspaceName: string;
  inviterName: string;
  role: "owner" | "member";
  setup: boolean;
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
      setup: invites.setup,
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
 * One transaction: validate, create or find the user, add the membership and
 * accept the invite. Any failure rolls back all of it.
 *
 * The link alone only ever signs in a new account (or an unclaimed setup
 * account). Any other existing account must already be signed in, as
 * `signedInUserId` from a verified session; no new session is created for it.
 */
export async function acceptInvite(
  token: string,
  name: string,
  signedInUserId?: string,
): Promise<{ userId: string; workspaceId: string; sessionToken: string | null }> {
  const trimmed = name.trim();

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
    const [existing] = await tx.select().from(users).where(eq(users.email, email)).for("update").limit(1);
    if (existing?.deactivatedAt) throw new ForbiddenError("This account is deactivated");
    // A system admin never joins a workspace: refusing here also covers
    // invites issued before the guard existed (bootstrap CLI, older releases).
    if (existing?.systemRole === "admin") throw new ForbiddenError("A system admin can't join a workspace");

    const signedIn = existing !== undefined && existing.id === signedInUserId;
    const claimingSetup = existing !== undefined && !signedIn && (await isUnclaimedSetupAccount(tx, existing, invite));
    if (existing && !signedIn && !claimingSetup) {
      throw new SignInRequiredError(`Sign in as ${email} to accept this invite`);
    }
    if (!signedIn && (trimmed.length < 1 || trimmed.length > 80)) {
      throw new ValidationError("Enter your name (1-80 characters).", { name: "Required" });
    }

    let userId = existing?.id;
    if (!userId) {
      const [created] = await tx.insert(users).values({ email, name: trimmed }).returning({ id: users.id });
      if (!created) throw new Error("Could not create user");
      userId = created.id;
    }

    if (claimingSetup) {
      if (existing && existing.name !== trimmed) {
        await tx.update(users).set({ name: trimmed, updatedAt: now() }).where(eq(users.id, userId));
      }
    } else {
      const [membership] = await tx
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.workspaceId, invite.workspaceId), eq(memberships.userId, userId)))
        .limit(1);
      if (membership) throw new ValidationError("Already a member of this workspace");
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

    if (signedIn) return { userId, workspaceId: invite.workspaceId, sessionToken: null };
    const { token: sessionToken, values } = newSessionValues(userId);
    await tx.insert(sessions).values(values);

    return { userId, workspaceId: invite.workspaceId, sessionToken };
  });
}
