import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { eq, inArray, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { projectMembers } from "@/db/schema/projects";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { getApiCtx } from "@/lib/api/auth";
import { createToken } from "@/lib/api/tokens";
import { findLoginUserByEmail } from "@/lib/auth/user";
import { env } from "@/lib/env";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { getByKey } from "@/lib/tickets/read-model";
import { projectViewerIds } from "@/lib/tickets/viewers";
import { pageAccessOf } from "@/lib/wiki/shared";
import * as workspaceService from "@/lib/workspaces/service";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function makeAdmin(): Promise<{ id: string; email: string; ctx: Ctx }> {
  const admin = await createUser();
  await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));
  return {
    id: admin.id,
    email: admin.email,
    ctx: { userId: admin.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set(), systemRole: "admin" },
  };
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
    const memberCtx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    const outsiderCtx: Ctx = {
      userId: (await createUser()).id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    // The system role governs the installation only:
    // without a membership the admin is indistinguishable from an outsider.
    expect(can(adminCtx, "workspace:manage", { workspaceId: workspace.id })).toBe(false);
    expect(can(adminCtx, "workspace:view", { workspaceId: workspace.id })).toBe(false);
    expect(can(adminCtx, "ticket:view", { workspaceId: workspace.id, projectId: project.id })).toBe(false);
    expect(() => assertCan(adminCtx, "workspace:manage", { workspaceId: workspace.id })).toThrow(NotFoundError);
    expect(() => assertCan(outsiderCtx, "workspace:view", { workspaceId: workspace.id })).toThrow(NotFoundError);
    expect(() => assertCan(memberCtx, "workspace:manage", { workspaceId: workspace.id })).not.toThrow();
  });

  it("cannot list or open workspaces it has no membership in", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ADM" });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, number: 1 });
    const { ctx } = await makeAdmin();

    const listed = await workspaceService.listForUser(ctx);
    expect(listed.map((row) => row.slug)).not.toContain(workspace.slug);

    await expect(workspaceService.getBySlugScoped(ctx, workspace.slug)).rejects.toThrow(NotFoundError);
    await expect(getByKey(ctx, workspace.id, `ADM-${ticket.number}`)).rejects.toThrow(NotFoundError);
  });

  it("ignores a leftover membership row, so the tenant plane stays closed", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ADM" });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, number: 1 });
    const admin = await makeAdmin();

    // The DB trigger refuses to create this row (see the trigger test below);
    // a session-local replica bypass simulates data written before the
    // migration existed without disabling the trigger for other test files.
    await db.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL session_replication_role = replica`);
      await tx.insert(memberships).values({ workspaceId: workspace.id, userId: admin.id, role: "owner" });
    });

    const ctx = await loadCtxForUser(admin.id);

    expect(ctx.memberships.size).toBe(0);
    expect((await workspaceService.listForUser(ctx)).map((row) => row.slug)).not.toContain(workspace.slug);
    await expect(workspaceService.getBySlugScoped(ctx, workspace.slug)).rejects.toThrow(NotFoundError);
    await expect(getByKey(ctx, workspace.id, `ADM-${ticket.number}`)).rejects.toThrow(NotFoundError);
    expect(
      pageAccessOf(ctx, workspace.id, {
        space: { defaultAccess: "none" as const },
        memberAccess: null,
        inheritSpaceAccess: true,
        grantAccess: null,
      }),
    ).toBe("none");
  });

  it("refuses memberships and promotions that would break the two-plane model (DB triggers)", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const admin = await makeAdmin();

    const membershipError = await createMembership({ workspaceId: workspace.id, userId: admin.id, role: "member" }).then(
      () => null,
      (error: { cause?: { code?: string; message?: string } }) => error.cause,
    );
    expect(membershipError?.code).toBe("23514");
    expect(membershipError?.message).toContain("system admins hold no workspace memberships");

    const member = await createUser();
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const promotionError = await db
      .update(users)
      .set({ systemRole: "admin" })
      .where(eq(users.id, member.id))
      .then(
        () => null,
        (error: { cause?: { code?: string; message?: string } }) => error.cause,
      );
    expect(promotionError?.code).toBe("23514");
    expect(promotionError?.message).toContain("still holds workspace memberships");

    // A membership-free account promotes fine: that is the supported path.
    const outsider = await createUser();
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, outsider.id));
    expect((await loadCtxForUser(outsider.id)).memberships.size).toBe(0);
  });

  it("cannot mint API tokens without a membership", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const admin = await makeAdmin();

    await expect(createToken(admin.ctx, workspace.id, { name: "nope", scopes: ["read"] })).rejects.toThrow(NotFoundError);

    // A real member's token lives and dies with their membership.
    const ownerCtx = await loadCtxForUser(owner.id);
    const { plainToken } = await createToken(ownerCtx, workspace.id, { name: "ci", scopes: ["read"] });
    const bearer = new Request("http://localhost/api/v1/x", { headers: { authorization: `Bearer ${plainToken}` } });
    expect((await getApiCtx(bearer))?.memberships.get(workspace.id)).toBe("owner");

    await db.delete(memberships).where(eq(memberships.userId, owner.id));
    expect(await getApiCtx(bearer)).toBeNull();
  });

  it("gets no wiki access beyond its membership: none spaces and restricted pages stay closed", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const admin = await makeAdmin();
    const space = { defaultAccess: "none" as const };

    // Pure admin: nothing.
    expect(pageAccessOf(admin.ctx, workspace.id, { space, memberAccess: null, inheritSpaceAccess: true, grantAccess: null })).toBe("none");
    expect(pageAccessOf(admin.ctx, workspace.id, { space, memberAccess: null, inheritSpaceAccess: false, grantAccess: null })).toBe("none");

    // A plain member: only what the space/page grants say, never the system role.
    const member: Ctx = {
      userId: admin.id,
      memberships: new Map([[workspace.id, "member"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    expect(pageAccessOf(member, workspace.id, { space, memberAccess: null, inheritSpaceAccess: true, grantAccess: null })).toBe("none");
    expect(pageAccessOf(member, workspace.id, { space, memberAccess: null, inheritSpaceAccess: false, grantAccess: "view" })).toBe("view");
  });

  it("is not a viewer of restricted projects unless listed or a workspace owner", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ADM" });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    await db.insert(projectMembers).values({ projectId: project.id, userId: owner.id, role: "lead" });
    await restrictProject(project.id);

    expect(await projectViewerIds(db, workspace.id, project.id, [member.id, owner.id])).toEqual([owner.id]);
    await db.insert(projectMembers).values({ projectId: project.id, userId: member.id, role: "member" });
    expect(await projectViewerIds(db, workspace.id, project.id, [member.id, owner.id])).toEqual([member.id, owner.id]);
  });

  it("sees nothing of a workspace whether it is active or archived", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const admin = await makeAdmin();
    expect((await loadCtxForUser(admin.id)).memberships.has(workspace.id)).toBe(false);

    await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, workspace.id));
    const ctx = await loadCtxForUser(admin.id);
    expect(ctx.memberships.has(workspace.id)).toBe(false);
    await expect(workspaceService.getBySlugScoped(ctx, workspace.slug)).rejects.toThrow(NotFoundError);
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
