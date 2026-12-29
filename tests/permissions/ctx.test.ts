import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { projectMembers, projects } from "@/db/schema/projects";
import { memberships, workspaces } from "@/db/schema/workspaces";
import type { Session } from "@/lib/auth/session";
import { getCtx, loadCtxForUser, loadCtxForUsers } from "@/lib/permissions/ctx";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const mocks = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.getSession }));

function sessionFor(userId: string, mfaPending = false): Session {
  return { id: "session-id", userId, mfaPending, expiresAt: new Date("2027-01-01T00:00:00Z") };
}

beforeEach(async () => {
  await resetTestDb();
  mocks.getSession.mockReset();
});

describe("getCtx archived workspace scoping", () => {
  it("omits archived workspaces from memberships used by server actions", async () => {
    const user = await createUser();
    const active = await createWorkspace({ ownerId: user.id });
    const archived = await createWorkspace({ ownerId: user.id });
    await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, archived.id));
    mocks.getSession.mockResolvedValue(sessionFor(user.id));

    const ctx = await getCtx();

    expect(ctx?.memberships.get(active.id)).toBe("owner");
    expect(ctx?.memberships.has(archived.id)).toBe(false);
    expect(ctx?.systemRole).toBe("user");
  });

  it("gives system admins no memberships at all, archived or not (two-plane model)", async () => {
    const owner = await createUser();
    const active = await createWorkspace({ ownerId: owner.id });
    const archived = await createWorkspace({ ownerId: owner.id });
    await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, archived.id));
    const admin = await createUser();
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));
    mocks.getSession.mockResolvedValue(sessionFor(admin.id));

    const ctx = await getCtx();

    expect(ctx?.memberships.size).toBe(0);
    expect(ctx?.memberships.has(active.id)).toBe(false);
    expect(ctx?.memberships.has(archived.id)).toBe(false);
    expect(ctx?.systemRole).toBe("admin");
  });

  it("treats a pending-MFA session as logged out", async () => {
    const user = await createUser();
    await createWorkspace({ ownerId: user.id });
    mocks.getSession.mockResolvedValue(sessionFor(user.id, true));
    expect(await getCtx()).toBeNull();
  });

  it("returns null with no session", async () => {
    mocks.getSession.mockResolvedValue(null);
    expect(await getCtx()).toBeNull();
  });
});

describe("loadCtxForUser", () => {
  it("strips all access from deactivated accounts, including system admins", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await db.delete(memberships).where(eq(memberships.userId, owner.id));
    await db.update(users).set({ systemRole: "admin", deactivatedAt: new Date() }).where(eq(users.id, owner.id));

    const ctx = await loadCtxForUser(owner.id, workspace.id);
    expect(ctx.memberships.size).toBe(0);
    expect(ctx.projectRoles.size).toBe(0);
    expect(ctx.restrictedProjects.size).toBe(0);
    expect(ctx.systemRole).toBe("user");
  });

  it("keeps a system admin on the system plane only, with no tenant access", async () => {
    const owner = await createUser();
    await createWorkspace({ ownerId: owner.id });
    await db.delete(memberships).where(eq(memberships.userId, owner.id));
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, owner.id));

    const ctx = await loadCtxForUser(owner.id);
    expect(ctx.systemRole).toBe("admin");
    expect(ctx.memberships.size).toBe(0);
    expect(ctx.projectRoles.size).toBe(0);
    expect(ctx.restrictedProjects.size).toBe(0);
  });

  it("loads own project roles and restricted projects, excluding archived workspaces", async () => {
    const owner = await createUser();
    const member = await createUser();
    const active = await createWorkspace({ ownerId: owner.id });
    const archived = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: active.id, userId: member.id, role: "member" });
    await createMembership({ workspaceId: archived.id, userId: member.id, role: "member" });
    const openProject = await createProject({ workspaceId: active.id, key: "OPEN" });
    await createProject({ workspaceId: active.id, key: "OPEN2" });
    const restricted = await createProject({ workspaceId: active.id, key: "SEC" });
    const archivedProject = await createProject({ workspaceId: archived.id, key: "OLD" });
    await db.update(projects).set({ restricted: true }).where(eq(projects.id, restricted.id));
    await db.insert(projectMembers).values({ projectId: restricted.id, userId: member.id, role: "lead" });
    await db.update(projects).set({ restricted: true }).where(eq(projects.id, archivedProject.id));
    await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, archived.id));

    const ctx = await loadCtxForUser(member.id);
    expect([...ctx.memberships.keys()]).toEqual([active.id]);
    expect(ctx.projectRoles.get(restricted.id)).toBe("lead");
    expect([...ctx.restrictedProjects]).toEqual([restricted.id]);
    expect(ctx.restrictedProjects.has(openProject.id)).toBe(false);
    const scoped = await loadCtxForUser(member.id, active.id);
    expect(scoped.restrictedProjects.has(restricted.id)).toBe(true);

    // Unknown users get an empty, non-admin context.
    const missing = await loadCtxForUser("00000000-0000-4000-8000-000000000000");
    expect(missing.memberships.size).toBe(0);
    expect(missing.systemRole).toBe("user");
    expect(missing.archivedProjectIds?.size).toBe(0);
  });

  it("loads no tenant access for an explicit workspaceId outside the caller's memberships", async () => {
    const owner = await createUser();
    const member = await createUser();
    const first = await createWorkspace({ ownerId: owner.id });
    const second = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: first.id, userId: member.id, role: "member" });

    const firstProject = await createProject({ workspaceId: first.id, key: "AAA" });
    await db.insert(projectMembers).values({ projectId: firstProject.id, userId: member.id, role: "lead" });
    const ctx = await loadCtxForUser(member.id, second.id);
    // Memberships are loaded for all workspaces, but project roles are scoped to the requested one.
    expect(ctx.memberships.get(first.id)).toBe("member");
    expect(ctx.projectRoles.size).toBe(0);
    expect(ctx.archivedProjectIds?.size).toBe(0);
  });

  it("loads archived project ids for both unscoped and workspace-scoped contexts", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const open = await createProject({ workspaceId: workspace.id, key: "OPEN" });
    const archived = await createProject({ workspaceId: workspace.id, key: "OLD" });
    await db.update(projects).set({ archivedAt: new Date() }).where(eq(projects.id, archived.id));

    const full = await loadCtxForUser(member.id);
    expect([...(full.archivedProjectIds ?? [])]).toEqual([archived.id]);
    expect(full.archivedProjectIds?.has(open.id)).toBe(false);
    const scoped = await loadCtxForUser(member.id, workspace.id);
    expect([...(scoped.archivedProjectIds ?? [])]).toEqual([archived.id]);
  });
});

describe("loadCtxForUsers", () => {
  it("returns an empty map for no ids", async () => {
    expect((await loadCtxForUsers([])).size).toBe(0);
  });

  it("batches normal, deactivated, admin and unknown users without leaking restricted projects", async () => {
    const owner = await createUser();
    const member = await createUser();
    const inactive = await createUser();
    const admin = await createUser();
    const first = await createWorkspace({ ownerId: owner.id });
    const second = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: first.id, userId: member.id, role: "member" });
    await createMembership({ workspaceId: second.id, userId: member.id, role: "member" });
    await createMembership({ workspaceId: first.id, userId: inactive.id, role: "member" });
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, inactive.id));
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));

    const secretFirst = await createProject({ workspaceId: first.id, key: "SEC1" });
    const secretSecond = await createProject({ workspaceId: second.id, key: "SEC2" });
    const archivedWorkspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: archivedWorkspace.id, userId: member.id, role: "member" });
    const archivedSecret = await createProject({ workspaceId: archivedWorkspace.id, key: "OLD" });
    await db.update(projects).set({ restricted: true }).where(eq(projects.id, secretFirst.id));
    await db.update(projects).set({ restricted: true }).where(eq(projects.id, secretSecond.id));
    await db.update(projects).set({ restricted: true }).where(eq(projects.id, archivedSecret.id));
    await db.insert(projectMembers).values({ projectId: secretFirst.id, userId: member.id, role: "viewer" });
    await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, archivedWorkspace.id));

    const unknownId = "00000000-0000-4000-8000-000000000000";
    const contexts = await loadCtxForUsers([owner.id, member.id, inactive.id, admin.id, owner.id, unknownId]);
    expect(contexts.size).toBe(5);
    expect(contexts.get(owner.id)?.memberships.get(first.id)).toBe("owner");
    expect(contexts.get(member.id)?.memberships.get(archivedWorkspace.id)).toBeUndefined();
    expect(contexts.get(member.id)?.projectRoles.get(secretFirst.id)).toBe("viewer");
    expect(new Set(contexts.get(member.id)?.restrictedProjects)).toEqual(new Set([secretFirst.id, secretSecond.id]));
    expect(contexts.get(inactive.id)?.memberships.size).toBe(0);
    expect(contexts.get(inactive.id)?.systemRole).toBe("user");
    expect(contexts.get(admin.id)?.memberships.size).toBe(0);
    expect(contexts.get(admin.id)?.systemRole).toBe("admin");
    expect(contexts.get(unknownId)?.memberships.size).toBe(0);
  });

  it("returns early when every requested user is inactive or an admin", async () => {
    const admin = await createUser();
    const inactive = await createUser();
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, inactive.id));
    const contexts = await loadCtxForUsers([admin.id, inactive.id]);
    expect(contexts.get(admin.id)?.systemRole).toBe("admin");
    expect(contexts.get(admin.id)?.archivedProjectIds?.size).toBe(0);
    expect(contexts.get(inactive.id)?.memberships.size).toBe(0);
  });

  it("batches archived project ids for active members", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const archived = await createProject({ workspaceId: workspace.id, key: "OLD" });
    await db.update(projects).set({ archivedAt: new Date() }).where(eq(projects.id, archived.id));

    const contexts = await loadCtxForUsers([member.id, owner.id]);
    expect([...(contexts.get(member.id)?.archivedProjectIds ?? [])]).toEqual([archived.id]);
    expect([...(contexts.get(owner.id)?.archivedProjectIds ?? [])]).toEqual([archived.id]);
  });
});

describe("loadCtxForUsers edge cases", () => {
  it("returns an empty context for an active user with no memberships", async () => {
    const loner = await createUser();
    const ctx = await loadCtxForUsers([loner.id]);
    expect(ctx.get(loner.id)).toEqual({
      userId: loner.id,
      memberships: new Map(),
      systemRole: "user",
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      archivedProjectIds: new Set(),
    });
  });
});
