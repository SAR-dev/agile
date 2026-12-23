import { execFileSync } from "node:child_process";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { announcements } from "@/db/schema/announcements";
import { loginCodes, recoveryCodes, sessions, users } from "@/db/schema/identity";
import { invites, memberships, workspaces } from "@/db/schema/workspaces";
import { getSystemHealth } from "@/lib/admin/health";
import * as adminService from "@/lib/admin/service";
import { verifyLoginCode } from "@/lib/auth/codes";
import { codeHash, newToken, sha256Hex } from "@/lib/auth/crypto";
import { generateTotpCode } from "@/lib/auth/totp";
import { env } from "@/lib/env";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import * as workspaceService from "@/lib/workspaces/service";
import { insertSession } from "../auth/helpers";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function makeAdmin(): Promise<{ ctx: Ctx; email: string; userId: string }> {
  const user = await createUser();
  await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, user.id));
  return {
    ctx: { userId: user.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set(), systemRole: "admin" },
    email: user.email,
    userId: user.id,
  };
}

async function issueCode(email: string, code: string) {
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
});

describe("admin controls", () => {
  it("lets a system admin sign in without 2FA, and gates sign-in once 2FA is set up", async () => {
    const { email, userId } = await makeAdmin();
    await issueCode(email, "123456");
    await expect(verifyLoginCode(email, "123456", "203.0.113.4")).resolves.toMatchObject({ ok: true, mfaPending: false });

    const secret = setupAdmin2fa(email);
    await issueCode(email, "654321");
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
