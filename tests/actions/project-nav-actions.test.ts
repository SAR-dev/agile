import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  homeNavAction,
  myWorkspacesAction,
  projectNavAction,
  setProjectSpaceAction,
  starredNavAction,
} from "@/app/actions/project-nav";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.set(SESSION_COOKIE, token);
}

describe("project navigation actions", () => {
  it("requires a session", async () => {
    expect((await starredNavAction({ ws: "demo" })).ok).toBe(false);
    expect((await myWorkspacesAction()).ok).toBe(false);
    expect((await projectNavAction({ ws: "demo", projectKey: "ENG" })).ok).toBe(false);
    expect((await homeNavAction({ ws: "demo" })).ok).toBe(false);
  });

  it("loads shell navigation, project counts and links a wiki space", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const space = await createSpace(ctx, workspace.id, { key: "DOCS", name: "Documentation" });
    await signInAs(owner.id);

    const starred = await starredNavAction({ ws: workspace.slug });
    expect(starred.ok).toBe(true);
    if (starred.ok) expect(starred.data.projects.some((item) => item.projectKey === "ENG")).toBe(true);

    const mine = await myWorkspacesAction();
    expect(mine.ok).toBe(true);
    if (mine.ok) expect(mine.data.some((item) => item.slug === workspace.slug)).toBe(true);

    const nav = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(nav.ok).toBe(true);
    if (nav.ok) expect(nav.data.triageEnabled).toBe(false);

    const home = await homeNavAction({ ws: workspace.slug });
    expect(home.ok).toBe(true);
    if (home.ok) expect(home.data.sprints).toBe(0);

    const linked = await setProjectSpaceAction({
      workspaceId: workspace.id,
      projectKey: project.key,
      spaceId: space.id,
      linked: true,
    });
    expect(linked.ok).toBe(true);
    const after = await projectNavAction({ ws: workspace.slug, projectKey: project.key });
    expect(after.ok).toBe(true);
    if (after.ok) expect(after.data.spaces.some((entry) => entry.key === "DOCS")).toBe(true);
  });
});
