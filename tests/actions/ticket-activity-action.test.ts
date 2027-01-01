import { beforeEach, describe, expect, it, vi } from "vitest";
import { listActivityPageAction } from "@/app/actions/ticket-activity";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { listEvents } from "@/lib/tickets/read-model";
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
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, outsider, workspace, ownerCtx: ctxFor(owner.id, "owner"), ctxFor };
}

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("listActivityPageAction", () => {
  it("pages older events for members, and refuses signed-out and outsider callers", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Active", type: "task" });
    const key = `ENG-${ticket.number}`;
    const events = await listEvents(s.ownerCtx, s.workspace.id, key);
    expect(events.length).toBeGreaterThan(0);
    const oldest = events[events.length - 1];
    if (!oldest) throw new Error("setup failed");

    expect((await listActivityPageAction({ workspaceId: s.workspace.id, key, before: String(oldest.id) })).ok).toBe(false);

    await signInAs(s.outsider.id);
    expect((await listActivityPageAction({ workspaceId: s.workspace.id, key, before: String(oldest.id) })).ok).toBe(false);

    await signInAs(s.member.id);
    const page = await listActivityPageAction({ workspaceId: s.workspace.id, key, before: String(oldest.id) });
    expect(page.ok).toBe(true);
    if (page.ok) {
      expect(page.data.events.every((event) => event.id < oldest.id)).toBe(true);
      expect(page.data.events.some((event) => event.id === oldest.id)).toBe(false);
    }

    expect((await listActivityPageAction({ workspaceId: s.workspace.id, key, before: "not-a-number" })).ok).toBe(false);
  });
});
