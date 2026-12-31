import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { memberships } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { type Action, assertCan, type Ctx, can, effectiveSpaceAccess, type Resource } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

// Point the db module at the real test database; no query results are mocked.
vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const WORKSPACE = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";

function ctxFor(userId: string): Ctx {
  const map = new Map<string, "owner" | "member">();
  if (userId === OWNER) map.set(WORKSPACE, "owner");
  if (userId === MEMBER) map.set(WORKSPACE, "member");
  return { userId, memberships: map, projectRoles: new Map(), restrictedProjects: new Set() };
}

const resource: Resource = { workspaceId: WORKSPACE };

const OWNER_ACTIONS: Action[] = [
  "workspace:manage",
  "member:invite",
  "member:remove",
  "member:role",
  "project:create",
  "project:update",
  "project:archive",
  "space:create",
];

const MEMBER_ACTIONS: Action[] = ["workspace:view", "project:view", "label:manage", "ticket:create", "ticket:edit", "ticket:comment"];

describe("can() role matrix", () => {
  it("allows owners every owner-only action", () => {
    const ctx = ctxFor(OWNER);
    for (const action of OWNER_ACTIONS) expect(can(ctx, action, resource)).toBe(true);
  });

  it("denies members every owner-only action", () => {
    const ctx = ctxFor(MEMBER);
    for (const action of OWNER_ACTIONS) expect(can(ctx, action, resource)).toBe(false);
  });

  it("allows members the member-level actions", () => {
    const ctx = ctxFor(MEMBER);
    for (const action of MEMBER_ACTIONS) expect(can(ctx, action, resource)).toBe(true);
  });

  it("denies users with no membership in the workspace", () => {
    const ctx = ctxFor(OTHER);
    for (const action of [...OWNER_ACTIONS, ...MEMBER_ACTIONS]) expect(can(ctx, action, resource)).toBe(false);
  });

  it("lets only the owner or reporter delete an ticket", () => {
    expect(can(ctxFor(OWNER), "ticket:delete", { ...resource, ownerId: OTHER })).toBe(true);
    expect(can(ctxFor(MEMBER), "ticket:delete", { ...resource, ownerId: MEMBER })).toBe(true);
    expect(can(ctxFor(MEMBER), "ticket:delete", { ...resource, ownerId: OTHER })).toBe(false);
  });
});

describe("can() meeting actions", () => {
  const MEETING_ACTIONS: Action[] = ["meeting:view", "meeting:edit"];

  it("allows members and owners to view and edit meetings", () => {
    for (const userId of [MEMBER, OWNER]) {
      for (const action of MEETING_ACTIONS) expect(can(ctxFor(userId), action, resource), `${userId}/${action}`).toBe(true);
    }
  });

  it("answers a non-member with not found and denies the check", () => {
    for (const action of MEETING_ACTIONS) {
      expect(can(ctxFor(OTHER), action, resource)).toBe(false);
      expect(() => assertCan(ctxFor(OTHER), action, resource)).toThrow(NotFoundError);
    }
  });

  it("lets a read-scoped API token view but not edit; a write token does both", () => {
    const token = (apiScopes: ("read" | "write")[]): Ctx => ({
      ...ctxFor(MEMBER),
      apiTokenId: "55555555-5555-4555-8555-555555555555",
      apiWorkspaceId: WORKSPACE,
      apiScopes,
    });
    expect(can(token(["read"]), "meeting:view", resource)).toBe(true);
    expect(can(token(["read"]), "meeting:edit", resource)).toBe(false);
    expect(can(token(["write"]), "meeting:view", resource)).toBe(true);
    expect(can(token(["write"]), "meeting:edit", resource)).toBe(true);
    expect(can(token([]), "meeting:view", resource)).toBe(false);
  });
});

describe("can() space access", () => {
  const withSpace: Resource = { workspaceId: WORKSPACE, space: { defaultAccess: "view", memberAccess: "edit" } };

  it("treats the workspace owner as a space admin", () => {
    expect(effectiveSpaceAccess(ctxFor(OWNER), { ...resource, space: { defaultAccess: "none", memberAccess: "none" } })).toBe("admin");
    expect(can(ctxFor(OWNER), "space:access", { ...resource, space: { defaultAccess: "none" } })).toBe(true);
  });

  it("prefers spaceMembers over defaultAccess", () => {
    expect(effectiveSpaceAccess(ctxFor(MEMBER), withSpace)).toBe("edit");
    expect(can(ctxFor(MEMBER), "page:edit", withSpace)).toBe(true);
  });

  it("falls back to defaultAccess with no membership row", () => {
    const fallback: Resource = { workspaceId: WORKSPACE, space: { defaultAccess: "view" } };
    expect(effectiveSpaceAccess(ctxFor(MEMBER), fallback)).toBe("view");
    expect(can(ctxFor(MEMBER), "page:view", fallback)).toBe(true);
    expect(can(ctxFor(MEMBER), "page:edit", fallback)).toBe(false);
  });

  it("denies page access when the resolved level is none", () => {
    const blocked: Resource = { workspaceId: WORKSPACE, space: { defaultAccess: "none", memberAccess: "none" } };
    expect(can(ctxFor(MEMBER), "page:view", blocked)).toBe(false);
    expect(can(ctxFor(MEMBER), "page:edit", blocked)).toBe(false);
  });

  it("reserves space access changes for space admins", () => {
    expect(can(ctxFor(MEMBER), "space:access", withSpace)).toBe(false);
    expect(can(ctxFor(MEMBER), "space:access", { ...withSpace, spaceAccess: "admin" })).toBe(true);
  });
});

describe("assertCan()", () => {
  it("throws not found for a workspace the user is not in", () => {
    expect(() => assertCan(ctxFor(OTHER), "workspace:manage", resource)).toThrow(NotFoundError);
  });

  it("throws forbidden for a role failure inside the workspace", () => {
    expect(() => assertCan(ctxFor(MEMBER), "workspace:manage", resource)).toThrow(ForbiddenError);
  });

  it("throws forbidden for a space access failure", () => {
    expect(() => assertCan(ctxFor(MEMBER), "page:edit", { ...resource, space: { defaultAccess: "view" } })).toThrow(ForbiddenError);
  });
});

describe("assertCan() with memberships loaded from Postgres", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("uses the real membership role and rejects non-members", async () => {
    const owner = await createUser();
    const member = await createUser();
    const outsider = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });

    const rows = await db
      .select({ userId: memberships.userId, role: memberships.role, workspaceId: memberships.workspaceId })
      .from(memberships)
      .where(eq(memberships.workspaceId, workspace.id));
    const ctxFromRows = (userId: string): Ctx => {
      const map = new Map<string, "owner" | "member">();
      for (const row of rows) {
        if (row.userId === userId) map.set(row.workspaceId, row.role === "owner" ? "owner" : "member");
      }
      return { userId, memberships: map, projectRoles: new Map(), restrictedProjects: new Set() };
    };

    const ownerCtx = ctxFromRows(owner.id);
    const memberCtx = ctxFromRows(member.id);
    const outsiderCtx = ctxFromRows(outsider.id);

    expect(() => assertCan(ownerCtx, "workspace:manage", { workspaceId: workspace.id })).not.toThrow();
    expect(() => assertCan(memberCtx, "workspace:manage", { workspaceId: workspace.id })).toThrow(ForbiddenError);
    expect(() => assertCan(outsiderCtx, "project:view", { workspaceId: workspace.id })).toThrow(NotFoundError);
  });

  it("blocks every action on an archived project except project:restore", () => {
    const projectId = "55555555-5555-4555-8555-555555555555";
    const ctx: Ctx = {
      ...ctxFor(OWNER),
      projectRoles: new Map([[projectId, "lead"]]),
      archivedProjectIds: new Set([projectId]),
    };
    const scoped: Resource = { workspaceId: WORKSPACE, projectId };
    expect(can(ctx, "ticket:view", scoped)).toBe(false);
    expect(can(ctx, "project:update", scoped)).toBe(false);
    expect(can(ctx, "project:restore", scoped)).toBe(true);
    expect(() => assertCan(ctx, "ticket:view", scoped)).toThrow(NotFoundError);
    expect(() => assertCan(ctx, "project:restore", scoped)).not.toThrow();

    // Hand-built legacy contexts without archivedProjectIds keep their old behaviour.
    const legacy: Ctx = { ...ctxFor(OWNER), projectRoles: new Map([[projectId, "lead"]]) };
    expect(can(legacy, "ticket:view", scoped)).toBe(true);
  });

  it("handles API tokens with no scopes array", () => {
    const ctx: Ctx = {
      ...ctxFor(OWNER),
      apiTokenId: "token-1",
      apiWorkspaceId: WORKSPACE,
      apiScopes: undefined,
    };
    expect(can(ctx, "ticket:view", resource)).toBe(false);
    expect(can(ctx, "ticket:edit", resource)).toBe(false);
  });

  it("applies project-scoped owner-only and own-content delete rules", () => {
    const project = "55555555-5555-4555-8555-555555555555";
    const ownerCtx: Ctx = { ...ctxFor(OWNER), projectRoles: new Map([[project, "lead"]]) };
    const leadCtx: Ctx = {
      ...ctxFor(MEMBER),
      projectRoles: new Map([[project, "lead"]]),
      restrictedProjects: new Set([project]),
    };
    const memberCtx: Ctx = {
      ...ctxFor(MEMBER),
      projectRoles: new Map([[project, "member"]]),
      restrictedProjects: new Set([project]),
    };
    const scoped: Resource = { workspaceId: WORKSPACE, projectId: project, ownerId: OTHER };
    expect(can(ownerCtx, "project:create", scoped)).toBe(true);
    expect(can(ownerCtx, "space:create", scoped)).toBe(true);
    expect(can(leadCtx, "project:create", scoped)).toBe(false);
    expect(can(leadCtx, "space:create", scoped)).toBe(false);
    expect(can(memberCtx, "project:create", scoped)).toBe(false);
    expect(can(leadCtx, "ticket:delete", scoped)).toBe(true);
    expect(can(leadCtx, "comment:delete", scoped)).toBe(true);
    expect(can(leadCtx, "attachment:delete", scoped)).toBe(true);
    expect(can(memberCtx, "ticket:delete", scoped)).toBe(false);
    expect(can(memberCtx, "ticket:delete", { ...scoped, ownerId: MEMBER })).toBe(true);
  });

  it("uses pre-resolved spaceAccess and pageAccess on project-scoped space actions", () => {
    const project = "55555555-5555-4555-8555-555555555555";
    const ctx: Ctx = {
      ...ctxFor(MEMBER),
      projectRoles: new Map([[project, "member"]]),
      restrictedProjects: new Set([project]),
    };
    expect(can(ctx, "space:access", { workspaceId: WORKSPACE, projectId: project, spaceAccess: "admin" })).toBe(true);
    expect(can(ctx, "page:edit", { workspaceId: WORKSPACE, projectId: project, spaceAccess: "edit", pageAccess: "edit" })).toBe(true);
  });
});
