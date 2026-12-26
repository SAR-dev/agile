import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { sessions, userSettings, users } from "@/db/schema/identity";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { newToken, sha256Hex } from "@/lib/auth/crypto";
import { acceptInvite, getPendingInvite, inviteStep, SignInRequiredError } from "@/lib/auth/invites";
import { findLoginUserByEmail } from "@/lib/auth/user";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { setNow } from "@/lib/time";
import { createActiveUser, insertInvite, insertSession, randomEmail, resetAuthDb } from "./helpers";

describe("invite acceptance", () => {
  let base: Date;

  beforeEach(async () => {
    await resetAuthDb();
    base = new Date();
    setNow(base);
  });

  afterEach(() => setNow(null));

  it("shows only a valid pending invite and never lets the client change its email", async () => {
    const { user, workspace } = await createActiveUser();
    const token = newToken();
    const email = randomEmail("invitee");
    await insertInvite(workspace.id, user.id, token, { email });
    expect(await getPendingInvite(token)).toMatchObject({
      email,
      workspaceId: workspace.id,
      workspaceName: "Test Workspace",
      inviterName: "Test User",
    });
    expect(await getPendingInvite(newToken())).toBeNull();
  });

  it("creates the user, membership, acceptance and session in one transaction", async () => {
    const { user, workspace } = await createActiveUser();
    const token = newToken();
    const email = randomEmail("invitee");
    await insertInvite(workspace.id, user.id, token, { email });

    const result = await acceptInvite(token, "  Ada Lovelace  ");
    const [created] = await db.select().from(users).where(eq(users.email, email));
    expect(created?.name).toBe("Ada Lovelace");
    expect(result).toMatchObject({ userId: created?.id, workspaceId: workspace.id });

    const membership = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, created?.id ?? "")));
    expect(membership).toHaveLength(1);
    const [invite] = await db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, sha256Hex(token)));
    expect(invite?.acceptedAt).not.toBeNull();
    expect(invite?.acceptedBy).toBe(created?.id);

    const session = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, created?.id ?? ""));
    expect(session).toHaveLength(1);
    expect(session[0]?.tokenHash).not.toBe(result.sessionToken);
  });

  it("adds a membership for an existing user without creating a second account", async () => {
    const { user } = await createActiveUser();
    const [other] = await db.insert(workspaces).values({ slug: "other-ws", name: "Other", createdBy: user.id }).returning();
    if (!other) throw new Error("missing workspace");
    const token = newToken();
    await insertInvite(other.id, user.id, token, { email: user.email });

    const before = await db.select().from(users);
    const result = await acceptInvite(token, "Ignored Name", user.id);
    const after = await db.select().from(users);
    expect(after).toHaveLength(before.length);
    expect(result.userId).toBe(user.id);
    expect(await db.select().from(memberships).where(eq(memberships.workspaceId, other.id))).toHaveLength(1);
  });

  it("never signs in an existing account from the link alone", async () => {
    const { user: victim } = await createActiveUser();
    const { user: attacker, workspace } = await createActiveUser();
    const token = newToken();
    await insertInvite(workspace.id, attacker.id, token, { email: victim.email, role: "owner" });

    for (const signedInUserId of [undefined, attacker.id]) {
      await expect(acceptInvite(token, "Mallory", signedInUserId)).rejects.toBeInstanceOf(SignInRequiredError);
    }
    expect(await db.select().from(sessions).where(eq(sessions.userId, victim.id))).toHaveLength(0);
    expect(await getPendingInvite(token)).not.toBeNull();
  });

  it("adds a signed-in account without creating another session", async () => {
    const { user } = await createActiveUser();
    const { user: inviter, workspace } = await createActiveUser();
    const token = newToken();
    await insertInvite(workspace.id, inviter.id, token, { email: user.email });

    const result = await acceptInvite(token, "", user.id);
    expect(result).toMatchObject({ userId: user.id, sessionToken: null });
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0);
  });

  it("tells the invite page which step applies", async () => {
    const { user } = await createActiveUser();
    const { workspace } = await createActiveUser();
    const invite = { email: user.email, workspaceId: workspace.id, role: "member" as const, setup: false };
    expect(await inviteStep({ ...invite, email: randomEmail("new") })).toBe("join");
    expect(await inviteStep(invite)).toBe("signIn");
    expect(await inviteStep(invite, user.id)).toBe("confirm");
  });

  it("lets an account without any membership sign in only while it has a pending invite", async () => {
    const { user: inviter, workspace } = await createActiveUser();
    const email = randomEmail("returning");
    await db.insert(users).values({ email, name: "Returning" });
    expect(await findLoginUserByEmail(email)).toBeNull();
    await insertInvite(workspace.id, inviter.id, newToken(), { email });
    expect(await findLoginUserByEmail(email)).toMatchObject({ email });
  });

  it("rejects expired, revoked and reused invites", async () => {
    const { user, workspace } = await createActiveUser();
    const expired = newToken();
    const revoked = newToken();
    const reused = newToken();
    await insertInvite(workspace.id, user.id, expired, { ttlMs: -1000 });
    await insertInvite(workspace.id, user.id, revoked, { revokedAt: base });
    await insertInvite(workspace.id, user.id, reused, { acceptedAt: base });

    await expect(acceptInvite(expired, "Name")).rejects.toBeInstanceOf(NotFoundError);
    await expect(acceptInvite(revoked, "Name")).rejects.toBeInstanceOf(NotFoundError);
    await expect(acceptInvite(reused, "Name")).rejects.toBeInstanceOf(NotFoundError);
    expect(await getPendingInvite(expired)).toBeNull();
  });

  it("refuses a deactivated account", async () => {
    const { user, workspace } = await createActiveUser();
    const token = newToken();
    await insertInvite(workspace.id, user.id, token, { email: user.email });
    await db.update(users).set({ deactivatedAt: base }).where(eq(users.id, user.id));
    await expect(acceptInvite(token, "Name")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("refuses a system admin account and leaves the invite pending", async () => {
    const { user, workspace } = await createActiveUser();
    const token = newToken();
    const adminEmail = randomEmail("admin");
    await insertInvite(workspace.id, user.id, token, { email: adminEmail });
    const [admin] = await db.insert(users).values({ email: adminEmail, name: "The Admin", systemRole: "admin" }).returning();
    if (!admin) throw new Error("Could not create admin");

    await expect(acceptInvite(token, "Name")).rejects.toBeInstanceOf(ForbiddenError);

    // Nothing was written: no membership, no acceptance, no session.
    expect(await db.select().from(memberships).where(eq(memberships.userId, admin.id))).toHaveLength(0);
    expect(await getPendingInvite(token)).toMatchObject({ email: adminEmail });
    expect(await db.select().from(sessions).where(eq(sessions.userId, admin.id))).toHaveLength(0);
  });

  it("starts the invitee's language from the invite unless they already chose one", async () => {
    const { user, workspace } = await createActiveUser();
    const email = randomEmail("invitee");
    const token = newToken();
    await insertInvite(workspace.id, user.id, token, { email });
    await db
      .update(invites)
      .set({ locale: "ja" })
      .where(eq(invites.tokenHash, sha256Hex(token)));

    const first = await acceptInvite(token, "Invitee");
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, first.userId));
    expect(settings?.locale).toBe("ja");

    // A language the person already chose wins over a later invite.
    const [other] = await db.insert(workspaces).values({ slug: "locale-other", name: "Other", createdBy: user.id }).returning();
    if (!other) throw new Error("missing workspace");
    const second = newToken();
    await insertInvite(other.id, user.id, second, { email });
    await db
      .update(invites)
      .set({ locale: "en" })
      .where(eq(invites.tokenHash, sha256Hex(second)));
    await acceptInvite(second, "Ignored Name", first.userId);
    const [unchanged] = await db.select().from(userSettings).where(eq(userSettings.userId, first.userId));
    expect(unchanged?.locale).toBe("ja");
  });

  it("requires a name and rolls back the whole transaction when membership already exists", async () => {
    const { user, workspace } = await createActiveUser();
    const token = newToken();
    const email = randomEmail("invitee");
    await insertInvite(workspace.id, user.id, token, { email });

    await expect(acceptInvite(token, "   ")).rejects.toBeInstanceOf(ValidationError);
    await expect(acceptInvite(token, "x".repeat(81))).rejects.toBeInstanceOf(ValidationError);

    const [duplicate] = await db.insert(users).values({ email, name: "Existing" }).returning();
    if (!duplicate) throw new Error("missing user");
    await db.insert(memberships).values({ workspaceId: workspace.id, userId: duplicate.id, role: "member" });
    await expect(acceptInvite(token, "New Name", duplicate.id)).rejects.toBeInstanceOf(ValidationError);

    const [invite] = await db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, sha256Hex(token)));
    expect(invite?.acceptedAt).toBeNull();
    expect(await db.select().from(sessions).where(eq(sessions.userId, duplicate.id))).toHaveLength(0);
    const [unchanged] = await db.select().from(users).where(eq(users.id, duplicate.id));
    expect(unchanged?.name).toBe("Existing");
  });

  it("claims a pre-created setup owner account instead of rejecting it as already a member", async () => {
    // Mirrors admin/CLI create-workspace: owner user + owner membership exist before first sign-in.
    const { user: admin } = await createActiveUser();
    const [workspace] = await db.insert(workspaces).values({ slug: "setup-ws", name: "Setup Workspace", createdBy: admin.id }).returning();
    if (!workspace) throw new Error("missing workspace");
    const email = randomEmail("owner");
    const [owner] = await db.insert(users).values({ email, name: "Sayed Rafi" }).returning();
    if (!owner) throw new Error("missing owner");
    await db.insert(memberships).values({ workspaceId: workspace.id, userId: owner.id, role: "owner" });
    const token = newToken();
    await insertInvite(workspace.id, admin.id, token, { email, role: "owner", setup: true });

    // Joining with the same name the admin entered must succeed, not report a duplicate.
    const result = await acceptInvite(token, "Sayed Rafi");
    expect(result).toMatchObject({ userId: owner.id, workspaceId: workspace.id });
    expect(await db.select().from(memberships).where(eq(memberships.userId, owner.id))).toHaveLength(1);
    const [invite] = await db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, sha256Hex(token)));
    expect(invite?.acceptedBy).toBe(owner.id);
    expect(await db.select().from(sessions).where(eq(sessions.userId, owner.id))).toHaveLength(1);
    const [claimed] = await db.select().from(users).where(eq(users.id, owner.id));
    expect(claimed?.name).toBe("Sayed Rafi");
  });

  it("adopts the entered name when claiming a setup owner, but still rejects accounts that already signed in", async () => {
    const { user: admin } = await createActiveUser();
    const [workspace] = await db
      .insert(workspaces)
      .values({ slug: "setup-ws-2", name: "Setup Workspace 2", createdBy: admin.id })
      .returning();
    if (!workspace) throw new Error("missing workspace");

    const email = randomEmail("owner");
    const [owner] = await db.insert(users).values({ email, name: "Typo Name" }).returning();
    if (!owner) throw new Error("missing owner");
    await db.insert(memberships).values({ workspaceId: workspace.id, userId: owner.id, role: "owner" });
    const token = newToken();
    await insertInvite(workspace.id, admin.id, token, { email, role: "owner", setup: true });
    await acceptInvite(token, "Corrected Name");
    const [claimed] = await db.select().from(users).where(eq(users.id, owner.id));
    expect(claimed?.name).toBe("Corrected Name");

    // An owner-membership account that already has a session (real sign-in) stays rejected.
    const email2 = randomEmail("owner");
    const [veteran] = await db.insert(users).values({ email: email2, name: "Veteran" }).returning();
    if (!veteran) throw new Error("missing veteran");
    await db.insert(memberships).values({ workspaceId: workspace.id, userId: veteran.id, role: "owner" });
    await insertSession(veteran.id);
    const token2 = newToken();
    await insertInvite(workspace.id, admin.id, token2, { email: email2, role: "owner", setup: true });
    await expect(acceptInvite(token2, "Veteran")).rejects.toBeInstanceOf(SignInRequiredError);
    const [invite2] = await db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, sha256Hex(token2)));
    expect(invite2?.acceptedAt).toBeNull();
  });

  it("does not let an owner-issued invite claim or rename a pre-created owner account", async () => {
    const { user: inviter, workspace } = await createActiveUser();
    const email = randomEmail("owner");
    const [owner] = await db.insert(users).values({ email, name: "Original" }).returning();
    if (!owner) throw new Error("missing owner");
    await db.insert(memberships).values({ workspaceId: workspace.id, userId: owner.id, role: "owner" });
    const token = newToken();
    await insertInvite(workspace.id, inviter.id, token, { email, role: "owner" });
    await expect(acceptInvite(token, "Renamed")).rejects.toBeInstanceOf(SignInRequiredError);
    const [unchanged] = await db.select().from(users).where(eq(users.id, owner.id));
    expect(unchanged?.name).toBe("Original");
  });
});
