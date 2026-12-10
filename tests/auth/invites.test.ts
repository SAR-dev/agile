import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { sessions, userSettings, users } from "@/db/schema/identity";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { newToken, sha256Hex } from "@/lib/auth/crypto";
import { acceptInvite, getPendingInvite } from "@/lib/auth/invites";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { setNow } from "@/lib/time";
import { createActiveUser, insertInvite, randomEmail, resetAuthDb } from "./helpers";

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
    const result = await acceptInvite(token, "Ignored Name");
    const after = await db.select().from(users);
    expect(after).toHaveLength(before.length);
    expect(result.userId).toBe(user.id);
    expect(await db.select().from(memberships).where(eq(memberships.workspaceId, other.id))).toHaveLength(1);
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
    await acceptInvite(second, "Ignored Name");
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
    await expect(acceptInvite(token, "New Name")).rejects.toBeInstanceOf(ValidationError);

    const [invite] = await db
      .select()
      .from(invites)
      .where(eq(invites.tokenHash, sha256Hex(token)));
    expect(invite?.acceptedAt).toBeNull();
    expect(await db.select().from(sessions).where(eq(sessions.userId, duplicate.id))).toHaveLength(0);
    const [unchanged] = await db.select().from(users).where(eq(users.id, duplicate.id));
    expect(unchanged?.name).toBe("Existing");
  });
});
