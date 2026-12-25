import { execFileSync } from "node:child_process";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as admin from "@/app/actions/admin";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { announcements } from "@/db/schema/announcements";
import { loginCodes, recoveryCodes, sessions, users } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { getSystemHealth } from "@/lib/admin/health";
import * as adminService from "@/lib/admin/service";
import { verifyLoginCode } from "@/lib/auth/codes";
import { codeHash, newToken, sha256Hex } from "@/lib/auth/crypto";
import { generateTotpCode } from "@/lib/auth/totp";
import { sendInviteEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { DEFAULT_REACTION_EMOJIS } from "@/lib/projects/reaction-emojis";
import * as workspaceService from "@/lib/workspaces/service";
import { insertSession } from "../auth/helpers";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

/** Session for the server actions under test; each test points it at its own user. */
const { mockGetSession } = vi.hoisted(() => ({ mockGetSession: vi.fn() }));
vi.mock("@/lib/auth/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/session")>()),
  getSession: mockGetSession,
}));

/** Emails are asserted, never sent: the SMTP default points at a live Mailpit. */
vi.mock("@/lib/email", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email")>()),
  sendInviteEmail: vi.fn(),
}));

/** No render scope in a test worker, so revalidating paths is a no-op. */
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function makeAdmin(): Promise<{ ctx: Ctx; email: string; userId: string }> {
  const user = await createUser();
  await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, user.id));
  return {
    ctx: { userId: user.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set(), systemRole: "admin" },
    email: user.email,
    userId: user.id,
  };
}

async function ticketCode(email: string, code: string) {
  await db.insert(loginCodes).values({
    email,
    codeHash: codeHash(email, code),
    tokenHash: sha256Hex(newToken()),
    expiresAt: new Date(Date.now() + 600_000),
    createdAt: new Date(),
  });
}

function setupAdmin2fa(email: string): string {
  const output = execFileSync("node", ["cli.js", "setup-admin-2fa", "--email", email], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: env.TEST_DATABASE_URL },
    encoding: "utf8",
  });
  const secret = /secret=([A-Z2-7]+)/.exec(output)?.[1];
  if (!secret) throw new Error(`No TOTP secret in CLI output: ${output}`);
  return secret;
}

beforeEach(async () => {
  await resetTestDb();
  await db.delete(adminAudit);
  await db.delete(announcements);
  vi.mocked(sendInviteEmail).mockReset().mockResolvedValue(true);
  mockGetSession.mockReset();
});

describe("admin controls", () => {
  it("lets a system admin sign in without 2FA, and gates sign-in once 2FA is set up", async () => {
    const { email, userId } = await makeAdmin();
    await ticketCode(email, "123456");
    await expect(verifyLoginCode(email, "123456", "203.0.113.4")).resolves.toMatchObject({ ok: true, mfaPending: false });

    const secret = setupAdmin2fa(email);
    await ticketCode(email, "654321");
    const result = await verifyLoginCode(email, "654321", "203.0.113.4");
    expect(result).toMatchObject({ ok: true, mfaPending: true });

    const [user] = await db.select().from(users).where(eq(users.id, userId));
    expect(user?.totpEnabled).toBe(true);
    expect((await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, userId))).length).toBe(10);
    expect(generateTotpCode(secret)).toMatch(/^\d{6}$/);
  });

  it("creates a workspace with a new owner, unique slug, invite and audit entry", async () => {
    const { ctx } = await makeAdmin();
    const ownerEmail = `owner-${Date.now()}@example.test`;
    const created = await adminService.createWorkspace(ctx, { name: "Acme Team", ownerEmail, ownerName: "Acme Owner" });
    expect(created.slug).toBe("acme-team");
    expect(created.setupToken).not.toBe("");

    const [owner] = await db.select().from(users).where(eq(users.email, ownerEmail));
    expect(owner?.name).toBe("Acme Owner");
    const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, created.id));
    expect(workspace?.createdBy).toBe(owner?.id);
    const [membership] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, created.id), eq(memberships.userId, owner?.id ?? "")));
    expect(membership?.role).toBe("owner");
    const [invite] = await db.select().from(invites).where(eq(invites.workspaceId, created.id));
    expect(invite?.role).toBe("owner");
    expect(invite?.tokenHash).toBe(sha256Hex(created.setupToken));
    expect(invite?.tokenHash).not.toContain(created.setupToken);

    const second = await adminService.createWorkspace(ctx, {
      name: "Acme Team",
      ownerEmail: `owner2-${Date.now()}@example.test`,
      ownerName: "Second Owner",
    });
    expect(second.slug).toBe("acme-team-2");

    const actions = (await db.select().from(adminAudit)).map((row) => row.action);
    expect(actions).toContain("workspace:create");
  });

  it("reuses an existing owner account and rejects non-admins and deactivated owners", async () => {
    const { ctx } = await makeAdmin();
    const existing = await createUser();
    const created = await adminService.createWorkspace(ctx, { name: "Reused", ownerEmail: existing.email, ownerName: "Ignored Name" });
    const [membership] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, created.id), eq(memberships.userId, existing.id)));
    expect(membership?.role).toBe("owner");

    const plainCtx: Ctx = { userId: existing.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
    await expect(adminService.createWorkspace(plainCtx, { name: "Nope", ownerEmail: "x@example.test", ownerName: "X" })).rejects.toThrow(
      ForbiddenError,
    );

    const deactivated = await createUser();
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, deactivated.id));
    await expect(adminService.createWorkspace(ctx, { name: "Ghost", ownerEmail: deactivated.email, ownerName: "Ghost" })).rejects.toThrow(
      ValidationError,
    );
  });

  it("sends the setup link by email only and rotates it on resend", async () => {
    const { ctx, userId } = await makeAdmin();
    mockGetSession.mockResolvedValue({ userId });
    const ownerEmail = `setup-${Date.now()}@example.test`;
    const sent: Array<{ to: Parameters<typeof sendInviteEmail>[0]; inviteUrl: string }> = [];
    vi.mocked(sendInviteEmail).mockImplementation(async (to, input) => {
      sent.push({ to, inviteUrl: input.inviteUrl });
      return true;
    });

    const result = await admin.adminCreateWorkspaceAction({ name: "Email Only", ownerEmail, ownerName: "Owner Name" });

    // Accepting a setup invite proves nothing about owning the address, so the
    // link must reach only the owner's inbox — never a client response.
    expect(result).toMatchObject({ ok: true });
    expect(JSON.stringify(result)).not.toContain("/invite/");
    expect(result.ok && result.data).toEqual({
      id: expect.any(String),
      slug: expect.any(String),
      name: "Email Only",
      emailed: true,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(ownerEmail);

    const id = result.ok ? result.data.id : "";
    const slug = result.ok ? result.data.slug : "";
    const prefix = `${env.APP_URL}/invite/`;
    const firstToken = (sent[0]?.inviteUrl ?? "").slice(prefix.length);
    const [original] = await db.select().from(invites).where(eq(invites.workspaceId, id));

    // Resending goes through the action: a fresh token is stored and emailed,
    // and the original link dies with the rotation.
    sent.length = 0;
    const resent = await admin.adminResendSetupEmailAction({ slug });
    expect(resent).toMatchObject({ ok: true, data: { emailed: true } });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe(ownerEmail);
    const resentToken = (sent[0]?.inviteUrl ?? "").slice(prefix.length);
    expect(resentToken).not.toBe("");
    const [rotated] = await db.select().from(invites).where(eq(invites.workspaceId, id));
    expect(rotated?.tokenHash).toBe(sha256Hex(resentToken));
    expect(rotated?.tokenHash).not.toBe(original?.tokenHash);
    expect(
      await db
        .select()
        .from(invites)
        .where(eq(invites.tokenHash, sha256Hex(firstToken))),
    ).toHaveLength(0);

    // A newer owner invite to someone else is not the setup invite.
    await db.insert(invites).values({
      workspaceId: id,
      email: "later-owner@example.test",
      role: "owner",
      tokenHash: sha256Hex("later-owner-token"),
      invitedBy: ctx.userId,
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect((await adminService.resendWorkspaceSetup(ctx, slug)).ownerEmail).toBe(ownerEmail);
    expect((await adminService.listAdminWorkspaces(ctx)).setupPending.has(id)).toBe(true);

    await expect(adminService.resendWorkspaceSetup(ctx, "no-such-workspace")).rejects.toThrow(NotFoundError);
    expect((await admin.adminResendSetupEmailAction({ slug: "no-such-workspace" })).ok).toBe(false);

    // A failed delivery still returns no link: the dialog offers a resend instead.
    vi.mocked(sendInviteEmail).mockResolvedValue(false);
    const failed = await admin.adminCreateWorkspaceAction({
      name: "No Mail",
      ownerEmail: `nomail-${Date.now()}@example.test`,
      ownerName: "Owner Name",
    });
    expect(failed.ok && failed.data.emailed).toBe(false);
    expect(JSON.stringify(failed)).not.toContain("/invite/");
  });

  it("lists workspaces with their owners and refuses non-admins", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser({ name: "Grace Hopper" });
    const workspace = await createWorkspace({ ownerId: owner.id, name: "Owners Test" });

    const listed = await adminService.listAdminWorkspaces(ctx);
    expect(listed.owners.get(workspace.id)).toEqual([{ name: "Grace Hopper", email: owner.email, status: "active" }]);

    const plainCtx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"] as const]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    await expect(adminService.listAdminWorkspaces(plainCtx)).rejects.toThrow(ForbiddenError);
  });

  it("refuses to make a system admin the owner", async () => {
    const { ctx, email, userId } = await makeAdmin();
    mockGetSession.mockResolvedValue({ userId });

    await expect(adminService.createWorkspace(ctx, { name: "Admin Owned", ownerEmail: email, ownerName: "Admin" })).rejects.toThrow(
      "A system admin can't be a workspace owner",
    );
    const result = await admin.adminCreateWorkspaceAction({ name: "Admin Owned", ownerEmail: email, ownerName: "Admin" });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error.message).toContain("system admin can't be a workspace owner");

    const plainCtx: Ctx = { userId, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
    await expect(adminService.resendWorkspaceSetup(plainCtx, "anything")).rejects.toThrow(ForbiddenError);
  });

  it("deactivates users, revokes sessions and resets 2FA with an audit trail", async () => {
    const { ctx } = await makeAdmin();
    const target = await createUser();
    const { token } = await insertSession(target.id);
    expect(token).toBeTruthy();

    await adminService.setUserActive(ctx, target.id, false);
    const [deactivated] = await db.select().from(users).where(eq(users.id, target.id));
    expect(deactivated?.deactivatedAt).not.toBeNull();
    expect((await db.select().from(sessions).where(eq(sessions.userId, target.id))).every((row) => row.revokedAt)).toBe(true);

    await adminService.revokeUserSessions(ctx, target.id);
    await adminService.resetUserTotp(ctx, target.id);
    const [reset] = await db.select().from(users).where(eq(users.id, target.id));
    expect(reset?.totpEnabled).toBe(false);
    expect(reset?.totpSecretEnc).toBeNull();

    const actions = (await db.select().from(adminAudit)).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(["user:deactivate", "user:sessions-revoke", "user:totp-reset"]));
  });

  it("refuses self-deactivation and leaves the account and audit log untouched", async () => {
    const { ctx, userId } = await makeAdmin();
    await expect(adminService.setUserActive(ctx, userId, false)).rejects.toThrow("You can't deactivate your own account");
    const [row] = await db.select().from(users).where(eq(users.id, userId));
    expect(row?.deactivatedAt).toBeNull();
    expect(await db.select().from(adminAudit)).toHaveLength(0);
  });

  it("refuses to deactivate the last active system admin", async () => {
    const first = await makeAdmin();
    const second = await createUser();
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, second.id));

    // Deactivating one of two admins is allowed.
    await adminService.setUserActive(first.ctx, second.id, false);
    const [deactivated] = await db.select().from(users).where(eq(users.id, second.id));
    expect(deactivated?.deactivatedAt).not.toBeNull();

    // With only one active admin left, another admin-plane actor cannot deactivate them.
    const staleAdminCtx: Ctx = {
      userId: second.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "admin",
    };
    await expect(adminService.setUserActive(staleAdminCtx, first.userId, false)).rejects.toThrow(
      "The last system admin cannot be deactivated",
    );
    const [survivor] = await db.select().from(users).where(eq(users.id, first.userId));
    expect(survivor?.deactivatedAt).toBeNull();
    expect((await db.select().from(adminAudit)).map((row) => row.action)).toEqual(["user:deactivate"]);
  });

  it("hides an archived workspace from members and admins alike in the tenant plane, and restores it from the system plane", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const memberCtx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await adminService.setWorkspaceArchived(ctx, workspace.slug, true);
    expect((await workspaceService.listForUser(memberCtx)).some((row) => row.id === workspace.id)).toBe(false);
    await expect(workspaceService.getBySlugScoped(memberCtx, workspace.slug)).rejects.toThrow(NotFoundError);
    // No implicit tenant access: the pure admin cannot list or open it either.
    expect((await workspaceService.listForUser(ctx)).some((row) => row.id === workspace.id)).toBe(false);
    await expect(workspaceService.getBySlugScoped(ctx, workspace.slug)).rejects.toThrow(NotFoundError);

    // Restoring needs no membership — it is a system-plane action.
    await adminService.setWorkspaceArchived(ctx, workspace.slug, false);
    expect((await workspaceService.listForUser(memberCtx)).some((row) => row.id === workspace.id)).toBe(true);

    await adminService.setWorkspaceQuota(ctx, workspace.slug, 1024);
    const [updated] = await db.select().from(workspaces).where(eq(workspaces.id, workspace.id));
    expect(updated?.attachmentQuotaBytes).toBe(1024);
  });

  it("creates and toggles announcements and reports system health", async () => {
    const { ctx } = await makeAdmin();
    const created = await adminService.createAnnouncement(ctx, { message: "Maintenance soon", kind: "maintenance" });
    if (!created) throw new Error("Announcement was not created");
    expect(created.kind).toBe("maintenance");
    await adminService.setAnnouncementActive(ctx, created.id, false);
    const [row] = await db.select().from(announcements).where(eq(announcements.id, created.id));
    expect(row?.active).toBe(false);

    const health = await getSystemHealth();
    expect(health.database).toBe("ok");
    expect(health.counts.users).toBeGreaterThan(0);
    expect((await db.select().from(adminAudit)).some((entry) => entry.action === "announcement:create")).toBe(true);
  });

  it("opens no workspace and writes no access audit without a membership", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await expect(workspaceService.getBySlugScoped(ctx, workspace.slug)).rejects.toThrow(NotFoundError);
    const rows = await db
      .select()
      .from(adminAudit)
      .where(and(eq(adminAudit.action, "workspace:view"), eq(adminAudit.targetId, workspace.id)));
    expect(rows.length).toBe(0);
  });
});

describe("user titles", () => {
  it("sets and clears a title as a system admin, and audits both", async () => {
    const admin = await makeAdmin();
    const user = await createUser();
    const set = await adminService.setUserTitle(admin.ctx, user.id, "  Staff engineer  ");
    expect(set.jobTitle).toBe("Staff engineer");
    const [row] = await db.select({ jobTitle: users.jobTitle }).from(users).where(eq(users.id, user.id));
    expect(row?.jobTitle).toBe("Staff engineer");
    const auditActions = async () =>
      (await db.select({ action: adminAudit.action }).from(adminAudit).where(eq(adminAudit.targetId, user.id))).map(
        (entry) => entry.action,
      );
    expect(await auditActions()).toContain("user:setTitle");

    await adminService.setUserTitle(admin.ctx, user.id, "");
    const [cleared] = await db.select({ jobTitle: users.jobTitle }).from(users).where(eq(users.id, user.id));
    expect(cleared?.jobTitle).toBeNull();
    expect(await auditActions()).toContain("user:clearTitle");
  });

  it("audits only real changes, and keeps the previous title", async () => {
    const admin = await makeAdmin();
    const user = await createUser();
    const rows = () => db.select().from(adminAudit).where(eq(adminAudit.targetId, user.id));

    await adminService.setUserTitle(admin.ctx, user.id, null);
    expect(await rows()).toHaveLength(0);

    await adminService.setUserTitle(admin.ctx, user.id, "Designer");
    await adminService.setUserTitle(admin.ctx, user.id, " Designer ");
    expect(await rows()).toHaveLength(1);

    await adminService.setUserTitle(admin.ctx, user.id, "Lead designer");
    const details = (await rows()).map((row) => row.detail);
    expect(details).toContainEqual({ email: user.email, title: "Lead designer", previousTitle: "Designer" });
  });

  it("refuses non-admins and unknown users", async () => {
    const admin = await makeAdmin();
    const user = await createUser();
    const plain: Ctx = {
      userId: user.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(adminService.setUserTitle(plain, user.id, "X")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(adminService.setUserTitle(admin.ctx, "00000000-0000-4000-8000-000000000000", "X")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("setting a workspace owner from the web UI", () => {
  it("appoints an existing account and audits the admin actor", async () => {
    const oldOwner = await createUser();
    const workspace = await createWorkspace({ ownerId: oldOwner.id });
    const candidate = await createUser({ name: "New Owner" });
    const { ctx, userId } = await makeAdmin();

    const result = await adminService.setWorkspaceOwner(ctx, { slug: workspace.slug, email: candidate.email });

    expect(result).toEqual({ email: candidate.email, slug: workspace.slug, created: false });
    const [row] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, candidate.id)));
    expect(row?.role).toBe("owner");

    const [audit] = await db.select().from(adminAudit).where(eq(adminAudit.action, "workspace:set-owner"));
    expect(audit?.actorId).toBe(userId);
    expect(audit?.detail).toMatchObject({ email: candidate.email, slug: workspace.slug, source: "ui" });
  });

  it("creates an account when a name is given and upgrades a member idempotently", async () => {
    const oldOwner = await createUser();
    const workspace = await createWorkspace({ ownerId: oldOwner.id });
    const { ctx } = await makeAdmin();
    const email = `new-owner-${Date.now()}@example.test`;

    const created = await adminService.setWorkspaceOwner(ctx, { slug: workspace.slug, email, name: "Brand New" });
    expect(created).toEqual({ email, slug: workspace.slug, created: true });
    const [user] = await db.select().from(users).where(eq(users.email, email));
    expect(user?.name).toBe("Brand New");
    expect(user?.deactivatedAt).toBeNull();

    const again = await adminService.setWorkspaceOwner(ctx, { slug: workspace.slug, email });
    expect(again.created).toBe(false);
    const owners = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.role, "owner")));
    expect(owners).toHaveLength(2);
  });

  it("refuses system admins, deactivated accounts, unknown workspaces, missing names and non-admins", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const { ctx, email: adminEmail } = await makeAdmin();
    const deactivated = await createUser();
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, deactivated.id));
    const plain: Ctx = {
      userId: owner.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(adminService.setWorkspaceOwner(ctx, { slug: workspace.slug, email: adminEmail })).rejects.toMatchObject({
      fields: { email: "systemAdmin" },
    });
    await expect(adminService.setWorkspaceOwner(ctx, { slug: workspace.slug, email: deactivated.email })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(adminService.setWorkspaceOwner(ctx, { slug: "no-such-workspace", email: deactivated.email })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      adminService.setWorkspaceOwner(ctx, { slug: workspace.slug, email: `nobody-${Date.now()}@example.test` }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      adminService.setWorkspaceOwner(plain, { slug: workspace.slug, email: `nobody-${Date.now()}@example.test`, name: "X" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.select().from(adminAudit).where(eq(adminAudit.action, "workspace:set-owner"))).toHaveLength(0);
  });
});

describe("reaction emoji settings", () => {
  it("lists a workspace's projects from the system plane and saves one with an audit entry", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const { ctx } = await makeAdmin();

    // No membership anywhere: the read is a pure system-plane query.
    const targets = await adminService.listReactionTargets(ctx, workspace.slug);
    expect(targets.workspaces.map((row) => row.slug)).toContain(workspace.slug);
    expect(targets.selected?.slug).toBe(workspace.slug);
    expect(targets.projects).toEqual([{ key: "ENG", name: project.name, archived: false, emojis: [...DEFAULT_REACTION_EMOJIS] }]);

    const saved = await adminService.setReactionEmojis(ctx, workspace.id, "ENG", ["🔥", "👍"]);
    expect(saved).toEqual(["🔥", "👍"]);
    const [stored] = await db.select().from(projects).where(eq(projects.id, project.id));
    expect(stored?.reactionEmojis).toEqual(["🔥", "👍"]);

    const [audit] = await db.select().from(adminAudit).where(eq(adminAudit.action, "settings:reaction-emojis"));
    expect(audit?.targetType).toBe("project");
    expect(audit?.detail).toMatchObject({ workspaceId: workspace.id, key: "ENG", emojis: ["🔥", "👍"] });
  });

  it("defaults to the first workspace, falls back on an unknown slug, and refuses non-admins", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createProject({ workspaceId: workspace.id, key: "ENG" });
    const { ctx } = await makeAdmin();

    expect((await adminService.listReactionTargets(ctx)).selected?.slug).toBe(workspace.slug);
    expect((await adminService.listReactionTargets(ctx, "no-such-workspace")).selected?.slug).toBe(workspace.slug);
    await expect(adminService.setReactionEmojis(ctx, workspace.id, "NOPE", ["👍"])).rejects.toBeInstanceOf(NotFoundError);

    const plain: Ctx = {
      userId: owner.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(adminService.listReactionTargets(plain)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(adminService.setReactionEmojis(plain, workspace.id, "ENG", ["👍"])).rejects.toBeInstanceOf(ForbiddenError);
  });
});
