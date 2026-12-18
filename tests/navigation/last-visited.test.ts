import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { homePathForUser, rememberedPath, rememberProject, rememberWorkspace } from "@/lib/navigation/last-visited";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

function ctxFor(userId: string, memberships: Map<string, "owner" | "member">, extra: Partial<Ctx> = {}): Ctx {
  return {
    userId,
    memberships,
    systemRole: extra.systemRole ?? "user",
    projectRoles: extra.projectRoles ?? new Map(),
    restrictedProjects: extra.restrictedProjects ?? new Set(),
  };
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const second = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const member = await createUser({ name: "Member" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const ctx = ctxFor(
    owner.id,
    new Map([
      [workspace.id, "owner"],
      [second.id, "owner"],
    ]),
  );
  return { owner, member, workspace, second, project, ctx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("rememberedPath", () => {
  it("returns null before anything is remembered", async () => {
    const { ctx } = await setup();
    expect(await rememberedPath(ctx)).toBeNull();
  });

  it("remembers the last workspace", async () => {
    const { ctx, workspace } = await setup();
    await rememberWorkspace(ctx.userId, workspace.id);
    expect(await rememberedPath(ctx)).toBe(`/w/${workspace.slug}`);
  });

  it("remembers the last project inside its workspace", async () => {
    const { ctx, workspace, project } = await setup();
    await rememberProject(ctx.userId, workspace.id, project.id);
    expect(await rememberedPath(ctx)).toBe(`/w/${workspace.slug}/p/${project.key}`);
  });

  it("ignores a project remembered in a different workspace", async () => {
    const { ctx, workspace, second, project } = await setup();
    await rememberProject(ctx.userId, workspace.id, project.id);
    await rememberWorkspace(ctx.userId, second.id);
    expect(await rememberedPath(ctx)).toBe(`/w/${second.slug}`);
  });

  it("falls back to the workspace when the remembered project is gone", async () => {
    const { ctx, workspace, project } = await setup();
    await rememberProject(ctx.userId, workspace.id, project.id);
    await db.update(userSettings).set({ lastProjectId: crypto.randomUUID() }).where(eq(userSettings.userId, ctx.userId));
    expect(await rememberedPath(ctx)).toBe(`/w/${workspace.slug}`);
  });

  it("does not leak a restricted project the user is not on", async () => {
    const { member, workspace, project } = await setup();
    await rememberProject(member.id, workspace.id, project.id);
    const restricted = ctxFor(member.id, new Map([[workspace.id, "member"]]), {
      restrictedProjects: new Set([project.id]),
    });
    expect(await rememberedPath(restricted)).toBe(`/w/${workspace.slug}`);
  });

  it("returns null when the user no longer belongs to the remembered workspace", async () => {
    const { ctx, workspace } = await setup();
    await rememberWorkspace(ctx.userId, workspace.id);
    const outsider = ctxFor(ctx.userId, new Map());
    expect(await rememberedPath(outsider)).toBeNull();
  });
});

describe("homePathForUser", () => {
  it("keeps system admins on /admin", async () => {
    const { owner } = await setup();
    expect(await homePathForUser(owner.id, "admin")).toBe("/admin");
  });

  it("sends a returning member to their last project", async () => {
    const { owner, workspace, project } = await setup();
    await rememberProject(owner.id, workspace.id, project.id);
    expect(await homePathForUser(owner.id, "user")).toBe(`/w/${workspace.slug}/p/${project.key}`);
  });

  it("falls back to the picker without history", async () => {
    const { owner } = await setup();
    expect(await homePathForUser(owner.id, "user")).toBe("/w");
  });
});
