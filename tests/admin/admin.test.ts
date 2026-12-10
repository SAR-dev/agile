import { execFileSync } from "node:child_process";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { announcements } from "@/db/schema/announcements";
import { loginCodes, recoveryCodes, sessions, users } from "@/db/schema/identity";
import { workspaces } from "@/db/schema/workspaces";
import { getSystemHealth } from "@/lib/admin/health";
import * as adminService from "@/lib/admin/service";
import { verifyLoginCode } from "@/lib/auth/codes";
import { codeHash, newToken, sha256Hex } from "@/lib/auth/crypto";
import { generateTotpCode } from "@/lib/auth/totp";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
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
    ctx: { userId: user.id, memberships: new Map(), systemRole: "admin" },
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

  it("archives a workspace for members but leaves it visible to admins", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const memberCtx: Ctx = { userId: owner.id, memberships: new Map([[workspace.id, "owner"]]), systemRole: "user" };

    await adminService.setWorkspaceArchived(ctx, workspace.slug, true);
    expect((await workspaceService.listForUser(memberCtx)).some((row) => row.id === workspace.id)).toBe(false);
    await expect(workspaceService.getBySlugScoped(memberCtx, workspace.slug)).rejects.toThrow(NotFoundError);
    expect((await workspaceService.listForUser(ctx)).some((row) => row.id === workspace.id)).toBe(true);
    await expect(workspaceService.getBySlugScoped(ctx, workspace.slug)).resolves.toMatchObject({ id: workspace.id, role: "owner" });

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

  it("records an admin's first cross-workspace access", async () => {
    const { ctx } = await makeAdmin();
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await workspaceService.getBySlugScoped(ctx, workspace.slug);
    const rows = await db
      .select()
      .from(adminAudit)
      .where(and(eq(adminAudit.action, "workspace:view"), eq(adminAudit.targetId, workspace.id)));
    expect(rows.length).toBe(1);
  });
});
