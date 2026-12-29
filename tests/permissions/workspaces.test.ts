import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { sessions, users } from "@/db/schema/identity";
import { projects as projectsTable } from "@/db/schema/projects";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { createSession } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createProjectSchema } from "@/lib/projects/schemas";
import * as projectService from "@/lib/projects/service";
import { setNow } from "@/lib/time";
import * as invitesService from "@/lib/workspaces/invites";
import { inviteMembersSchema, updateWorkspaceSchema } from "@/lib/workspaces/schemas";
import * as service from "@/lib/workspaces/service";
import { resetTestDb } from "../factories/test-db";
import { createInvite, createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

// Point the db module at the real test database; no query results are mocked.
vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const FIXED_NOW = new Date("2026-12-06T12:00:00Z");

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const outsider = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  const memberCtx: Ctx = {
    userId: member.id,
    memberships: new Map([[workspace.id, "member"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  const outsiderCtx: Ctx = { userId: outsider.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
  return { owner, member, outsider, workspace, ownerCtx, memberCtx, outsiderCtx };
}

async function workspaceName(id: string): Promise<string | undefined> {
  const [row] = await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, id)).limit(1);
  return row?.name;
}

async function roleOf(workspaceId: string, userId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  return row?.role;
}

beforeEach(async () => {
  await resetTestDb();
  setNow(FIXED_NOW);
});

afterEach(() => setNow(null));

describe("workspace settings: five cases", () => {
  it("rejects a caller with no membership and changes nothing", async () => {
    const { workspace, outsiderCtx } = await setup();
    await expect(service.updateSettings(outsiderCtx, workspace.slug, { name: "Hacked" })).rejects.toThrow(NotFoundError);
    expect(await workspaceName(workspace.id)).toBe(workspace.name);
  });

  it("returns not found for a user of a different workspace and changes nothing", async () => {
    const { workspace } = await setup();
    const otherOwner = await createUser();
    const otherWorkspace = await createWorkspace({ ownerId: otherOwner.id });
    const otherCtx: Ctx = {
      userId: otherOwner.id,
      memberships: new Map([[otherWorkspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    await expect(service.updateSettings(otherCtx, workspace.slug, { name: "Hacked" })).rejects.toThrow(NotFoundError);
    expect(await workspaceName(workspace.id)).toBe(workspace.name);
  });

  it("forbids a member and changes nothing", async () => {
    const { workspace, memberCtx } = await setup();
    await expect(service.updateSettings(memberCtx, workspace.slug, { name: "Member edit" })).rejects.toThrow(ForbiddenError);
    expect(await workspaceName(workspace.id)).toBe(workspace.name);
  });

  it("lets the owner update settings", async () => {
    const { workspace, ownerCtx } = await setup();
    const updated = await service.updateSettings(ownerCtx, workspace.slug, { name: "Renamed" });
    expect(updated.name).toBe("Renamed");
    expect(await workspaceName(workspace.id)).toBe("Renamed");
  });

  it("rejects invalid input without writing", async () => {
    const { workspace } = await setup();
    expect(() => updateWorkspaceSchema.parse({ slug: workspace.slug, name: "" })).toThrow();
    expect(() => updateWorkspaceSchema.parse({ slug: "Bad Slug", name: "Fine" })).toThrow();
    expect(await workspaceName(workspace.id)).toBe(workspace.name);
  });
});

describe("member roles and removal", () => {
  it("forbids members from changing roles and removing members", async () => {
    const { workspace, member, owner, memberCtx } = await setup();
    await expect(service.changeRole(memberCtx, workspace.slug, member.id, "owner")).rejects.toThrow(ForbiddenError);
    await expect(service.removeMember(memberCtx, workspace.slug, owner.id)).rejects.toThrow(ForbiddenError);
    expect(await roleOf(workspace.id, member.id)).toBe("member");
    expect(await roleOf(workspace.id, owner.id)).toBe("owner");
  });

  it("lets the owner demote a member but guards the last owner", async () => {
    const { workspace, owner, member, ownerCtx } = await setup();
    const promoted = await service.changeRole(ownerCtx, workspace.slug, member.id, "owner");
    expect(promoted.role).toBe("owner");
    await service.changeRole(ownerCtx, workspace.slug, member.id, "member");
    await expect(service.changeRole(ownerCtx, workspace.slug, owner.id, "member")).rejects.toThrow(ValidationError);
    expect(await roleOf(workspace.id, owner.id)).toBe("owner");
  });

  it("lets the owner remove a member but never the last owner", async () => {
    const { workspace, member, owner, ownerCtx } = await setup();
    await expect(service.removeMember(ownerCtx, workspace.slug, owner.id)).rejects.toThrow(ValidationError);
    expect(await service.removeMember(ownerCtx, workspace.slug, member.id)).toEqual({ userId: member.id });
    expect(await roleOf(workspace.id, member.id)).toBeUndefined();
  });

  it("revokes the removed member's sessions", async () => {
    const { workspace, member, ownerCtx } = await setup();
    const { session } = await createSession(member.id);
    await service.removeMember(ownerCtx, workspace.slug, member.id);
    const [row] = await db.select({ revokedAt: sessions.revokedAt }).from(sessions).where(eq(sessions.id, session.id)).limit(1);
    expect(row?.revokedAt).not.toBeNull();
  });

  it("lets a member leave, blocks the last owner, and hides the workspace from outsiders", async () => {
    const { workspace, member, owner, memberCtx, ownerCtx, outsiderCtx } = await setup();
    await expect(service.leaveWorkspace(ownerCtx, workspace.slug)).rejects.toThrow(ValidationError);
    expect(await roleOf(workspace.id, owner.id)).toBe("owner");
    await expect(service.leaveWorkspace(outsiderCtx, workspace.slug)).rejects.toThrow(NotFoundError);
    await expect(service.leaveWorkspace(memberCtx, workspace.slug)).resolves.toEqual({ workspaceId: workspace.id });
    expect(await roleOf(workspace.id, member.id)).toBeUndefined();
    expect(await roleOf(workspace.id, owner.id)).toBe("owner");
  });

  it("rejects cross-workspace paired ids without changing either workspace", async () => {
    const { workspace, ownerCtx } = await setup();
    const otherOwner = await createUser();
    const otherWorkspace = await createWorkspace({ ownerId: otherOwner.id });
    await expect(service.changeRole(ownerCtx, workspace.slug, otherOwner.id, "member")).rejects.toThrow(NotFoundError);
    await expect(service.removeMember(ownerCtx, workspace.slug, otherOwner.id)).rejects.toThrow(NotFoundError);
    expect(await roleOf(otherWorkspace.id, otherOwner.id)).toBe("owner");
  });
});

describe("invites", () => {
  it("forbids members and accepts valid owner invites with a seven-day expiry", async () => {
    const { workspace, memberCtx, ownerCtx } = await setup();
    await expect(invitesService.invite(memberCtx, workspace.slug, ["new@example.test"], "member")).rejects.toThrow(ForbiddenError);
    expect(() => inviteMembersSchema.parse({ slug: workspace.slug, emails: ["not-an-email"], role: "member" })).toThrow();
    const sent = await invitesService.invite(ownerCtx, workspace.slug, ["a@example.test", "b@example.test"], "member");
    expect(sent).toHaveLength(2);
    for (const item of sent) {
      expect(item.expiresAt.getTime()).toBe(FIXED_NOW.getTime() + 7 * 86400_000);
      expect(item.token).not.toBe("");
    }
    expect((await invitesService.listInvites(ownerCtx, workspace.slug)).map((row) => row.email)).toHaveLength(2);
    expect(sent[0]?.email).toBe("a@example.test");
  });

  it("enforces the per-workspace daily cap and hides other workspaces", async () => {
    const { workspace, ownerCtx } = await setup();
    const otherOwner = await createUser();
    const otherWorkspace = await createWorkspace({ ownerId: otherOwner.id });
    const otherCtx: Ctx = {
      userId: otherOwner.id,
      memberships: new Map([[otherWorkspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    await expect(invitesService.invite(otherCtx, workspace.slug, ["c@example.test"], "member")).rejects.toThrow(NotFoundError);
    for (let index = 0; index < 20; index += 1) {
      await createInvite({ workspaceId: workspace.id, invitedBy: ownerCtx.userId });
    }
    await expect(invitesService.invite(ownerCtx, workspace.slug, ["over@example.test"], "member")).rejects.toThrow(RateLimitError);
    expect((await invitesService.listInvites(ownerCtx, workspace.slug)).length).toBeGreaterThanOrEqual(20);
  });

  it("resends and revokes owner invites, but not from another workspace", async () => {
    const { workspace, ownerCtx, memberCtx, owner } = await setup();
    const invite = await createInvite({ workspaceId: workspace.id, invitedBy: owner.id });
    await expect(invitesService.resendInvite(memberCtx, invite.id)).rejects.toThrow(ForbiddenError);
    const otherOwner = await createUser();
    await createWorkspace({ ownerId: otherOwner.id });
    const otherCtx: Ctx = { userId: otherOwner.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
    await expect(invitesService.revokeInvite(otherCtx, invite.id)).rejects.toThrow(NotFoundError);
    const resent = await invitesService.resendInvite(ownerCtx, invite.id);
    expect(resent.token).not.toBe("");
    const revoked = await invitesService.revokeInvite(ownerCtx, invite.id);
    expect(revoked.revokedAt.getTime()).toBe(FIXED_NOW.getTime());
    await expect(invitesService.revokeInvite(ownerCtx, invite.id)).rejects.toThrow(ValidationError);
  });

  it("rate limits repeated invite resends per owner", async () => {
    const { workspace, ownerCtx, owner } = await setup();
    const invite = await createInvite({ workspaceId: workspace.id, invitedBy: owner.id });
    for (let index = 0; index < 20; index += 1) {
      await invitesService.resendInvite(ownerCtx, invite.id);
    }
    await expect(invitesService.resendInvite(ownerCtx, invite.id)).rejects.toThrow(RateLimitError);
  });

  it("refuses to invite a system admin", async () => {
    const { workspace, ownerCtx } = await setup();
    const admin = await createUser();
    await db.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));

    await expect(invitesService.invite(ownerCtx, workspace.slug, [admin.email], "member")).rejects.toThrow(ValidationError);
    expect(await invitesService.listInvites(ownerCtx, workspace.slug)).toHaveLength(0);
  });
});

describe("projects and labels", () => {
  it("allows only owners to create projects, with a valid key", async () => {
    const { workspace, ownerCtx, memberCtx, outsiderCtx } = await setup();
    await projectService.create(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
    await expect(projectService.create(memberCtx, workspace.id, { key: "OPS", name: "Ops" })).rejects.toThrow(ForbiddenError);
    await expect(projectService.create(outsiderCtx, workspace.id, { key: "OPS", name: "Ops" })).rejects.toThrow(NotFoundError);
    await expect(projectService.create(ownerCtx, workspace.id, { key: "bad", name: "Bad" })).rejects.toThrow(ValidationError);
    await expect(projectService.create(ownerCtx, workspace.id, { key: "VEGAS", name: "Too Long" })).rejects.toThrow(ValidationError);
    expect(() => createProjectSchema.parse({ workspaceId: workspace.id, key: "bad", name: "Bad" })).toThrow();
    expect(() => createProjectSchema.parse({ workspaceId: workspace.id, key: "VEGAS", name: "Too Long" })).toThrow();
    expect(() => createProjectSchema.parse({ workspaceId: workspace.id, key: "1VEGA", name: "No Digit First" })).toThrow();
    expect(() => createProjectSchema.parse({ workspaceId: workspace.id, key: "VEGA", name: "Vega" })).not.toThrow();
  });

  it("scopes project reads and settings by workspace", async () => {
    const { workspace, ownerCtx, memberCtx, outsiderCtx } = await setup();
    const other = await createUser();
    const otherWorkspace = await createWorkspace({ ownerId: other.id });
    await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });
    await expect(projectService.getScoped(ownerCtx, workspace.id, "EXT")).rejects.toThrow(NotFoundError);
    await expect(projectService.getScoped(outsiderCtx, workspace.id, "ENG")).rejects.toThrow(NotFoundError);
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    await expect(projectService.updateSettings(memberCtx, workspace.id, "ENG", { name: "Nope" })).rejects.toThrow(ForbiddenError);
    await expect(projectService.archive(memberCtx, workspace.id, "ENG")).rejects.toThrow(ForbiddenError);
    const updated = await projectService.updateSettings(ownerCtx, workspace.id, "ENG", { name: "Yes" });
    expect(updated.name).toBe("Yes");
    const archived = await projectService.archive(ownerCtx, workspace.id, "ENG");
    expect(archived.archivedAt).not.toBeNull();
    const [still] = await db.select({ name: projectsTable.name }).from(projectsTable).where(eq(projectsTable.id, project.id)).limit(1);
    expect(still?.name).toBe("Yes");
  });

  it("lets members manage labels but rejects a label from another project", async () => {
    const { workspace, memberCtx, ownerCtx } = await setup();
    const first = await createProject({ workspaceId: workspace.id, key: "AAA" });
    await createProject({ workspaceId: workspace.id, key: "BBB" });
    const label = await projectService.createLabel(memberCtx, workspace.id, "AAA", { name: "bug", color: "#ff0000" });
    expect(label.projectId).toBe(first.id);
    await expect(projectService.renameLabel(memberCtx, workspace.id, "BBB", label.id, "hack")).rejects.toThrow(NotFoundError);
    await expect(projectService.deleteLabel(ownerCtx, workspace.id, "BBB", label.id)).rejects.toThrow(NotFoundError);
    expect((await projectService.listLabels(memberCtx, workspace.id, "AAA")).map((row) => row.id)).toContain(label.id);
    expect((await projectService.listLabels(memberCtx, workspace.id, "BBB")).map((row) => row.id)).not.toContain(label.id);
  });

  it("scopes stars to the workspace of the target", async () => {
    const { workspace, memberCtx } = await setup();
    const other = await createUser();
    const otherWorkspace = await createWorkspace({ ownerId: other.id });
    const foreign = await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });
    await expect(projectService.toggleStar(memberCtx, workspace.id, "project", foreign.id)).rejects.toThrow(NotFoundError);
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    expect(await projectService.toggleStar(memberCtx, workspace.id, "project", project.id)).toEqual({ starred: true });
    expect(await projectService.toggleStar(memberCtx, workspace.id, "project", project.id)).toEqual({ starred: false });
  });
});
