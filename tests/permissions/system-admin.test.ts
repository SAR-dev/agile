import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { eq, inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { findLoginUserByEmail } from "@/lib/auth/user";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { getByKey } from "@/lib/issues/read-model";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import * as workspaceService from "@/lib/workspaces/service";
import { createIssue } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function makeAdmin(): Promise<{ id: string; email: string; ctx: Ctx }> {
  const admin = await createUser();
  await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));
  return { id: admin.id, email: admin.email, ctx: { userId: admin.id, memberships: new Map(), systemRole: "admin" } };
}

function cli(command: string, email: string): string {
  return execFileSync("node", ["cli.js", command, "--email", email], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: env.TEST_DATABASE_URL },
    encoding: "utf8",
  });
}

const execFileAsync = promisify(execFile);

function cliAsync(command: string, email: string) {
  return execFileAsync("node", ["cli.js", command, "--email", email], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: env.TEST_DATABASE_URL },
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("system admin", () => {
  it("can log in with no workspace membership", async () => {
    const { email, ctx } = await makeAdmin();
    const found = await findLoginUserByEmail(email);
    expect(found?.systemRole).toBe("admin");
    expect(ctx.memberships.size).toBe(0);

    const outsider = await createUser();
    expect(await findLoginUserByEmail(outsider.email)).toBeNull();
  });

  it("has no tenant access without a membership, exactly like an outsider", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ADM" });
    const { ctx: adminCtx } = await makeAdmin();
    const memberCtx: Ctx = { userId: owner.id, memberships: new Map([[workspace.id, "owner"]]), systemRole: "user" };
    const outsiderCtx: Ctx = { userId: (await createUser()).id, memberships: new Map(), systemRole: "user" };

    // The system role governs the installation only (docs/system-admin.md):
    // without a membership the admin is indistinguishable from an outsider.
    expect(can(adminCtx, "workspace:manage", { workspaceId: workspace.id })).toBe(false);
    expect(can(adminCtx, "workspace:view", { workspaceId: workspace.id })).toBe(false);
    expect(can(adminCtx, "issue:view", { workspaceId: workspace.id, projectId: project.id })).toBe(false);
    expect(() => assertCan(adminCtx, "workspace:manage", { workspaceId: workspace.id })).toThrow(NotFoundError);
    expect(() => assertCan(outsiderCtx, "workspace:view", { workspaceId: workspace.id })).toThrow(NotFoundError);
    expect(() => assertCan(memberCtx, "workspace:manage", { workspaceId: workspace.id })).not.toThrow();
  });

  it("cannot list or open workspaces it has no membership in", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ADM" });
    const issue = await createIssue({ projectId: project.id, reporterId: owner.id, number: 1 });
    const { ctx } = await makeAdmin();

    const listed = await workspaceService.listForUser(ctx);
    expect(listed.map((row) => row.slug)).not.toContain(workspace.slug);

    await expect(workspaceService.getBySlugScoped(ctx, workspace.slug)).rejects.toThrow(NotFoundError);
    await expect(getByKey(ctx, workspace.id, `ADM-${issue.number}`)).rejects.toThrow(NotFoundError);
  });

  it("acts as an ordinary member or owner where it actually holds membership", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ADM" });
    const issue = await createIssue({ projectId: project.id, reporterId: owner.id, number: 1 });
    const admin = await makeAdmin();
    await createMembership({ workspaceId: workspace.id, userId: admin.id, role: "member" });
    const memberAdminCtx: Ctx = { userId: admin.id, memberships: new Map([[workspace.id, "member"]]), systemRole: "admin" };

    const listed = await workspaceService.listForUser(memberAdminCtx);
    expect(listed.map((row) => row.role)).toEqual(["member"]);
    expect((await workspaceService.getBySlugScoped(memberAdminCtx, workspace.slug)).role).toBe("member");
    expect((await getByKey(memberAdminCtx, workspace.id, `ADM-${issue.number}`)).id).toBe(issue.id);

    // Member rights only: no owner actions, and restricted projects stay shut.
    expect(can(memberAdminCtx, "workspace:manage", { workspaceId: workspace.id })).toBe(false);
    const restrictedCtx: Ctx = { ...memberAdminCtx, restrictedProjects: new Set([project.id]) };
    expect(can(restrictedCtx, "issue:view", { workspaceId: workspace.id, projectId: project.id })).toBe(false);
    expect(() => assertCan(restrictedCtx, "issue:view", { workspaceId: workspace.id, projectId: project.id })).toThrow(NotFoundError);

    // A real owner membership still confers owner rights — in that workspace only.
    const ownerAdminCtx: Ctx = { userId: admin.id, memberships: new Map([[workspace.id, "owner"]]), systemRole: "admin" };
    expect(can(ownerAdminCtx, "workspace:manage", { workspaceId: workspace.id })).toBe(true);
    expect(can(ownerAdminCtx, "issue:view", { workspaceId: workspace.id, projectId: project.id })).toBe(true);
  });

  it("promotes and demotes through the CLI with an audit trail", async () => {
    const target = (await createUser()).email;
    const second = (await createUser()).email;
    cli("promote-admin", target);
    cli("promote-admin", second);
    const [promoted] = await db.select().from(users).where(eq(users.email, target));
    expect(promoted?.systemRole).toBe("admin");

    const audit = await db.select().from(adminAudit);
    expect(audit.map((row) => row.action)).toContain("admin:promote");

    cli("demote-admin", target);
    const [demoted] = await db.select().from(users).where(eq(users.email, target));
    expect(demoted?.systemRole).toBe("user");

    // With one admin left, demoting it must be refused.
    expect(() => cli("demote-admin", second)).toThrow();
  });

  it("never demotes the last admin when two demotions run at the same time", async () => {
    const first = (await createUser()).email;
    const second = (await createUser()).email;
    cli("promote-admin", first);
    cli("promote-admin", second);

    // Repeat: before the admin rows were locked, about a quarter of runs demoted both.
    for (let round = 0; round < 6; round++) {
      await db
        .update(users)
        .set({ systemRole: "admin" })
        .where(inArray(users.email, [first, second]));
      await Promise.allSettled([cliAsync("demote-admin", first), cliAsync("demote-admin", second)]);
      const remaining = await db.select({ id: users.id }).from(users).where(eq(users.systemRole, "admin"));
      expect(remaining.length).toBe(1);
    }
  });
});
