import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  archiveStatusAction,
  archiveTypeAction,
  changeMemberRoleAction,
  createStatusAction,
  createTypeAction,
  reorderStatusesAction,
  reorderTypesAction,
  restoreStatusAction,
  restoreTypeAction,
  searchMembersAction,
  setTransitionsAction,
  updateStatusAction,
  updateTypeAction,
  updateWorkspaceSettingsAction,
} from "@/app/actions/workspaces";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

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
  return { owner, member, outsider, workspace };
}

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("workspace settings actions", () => {
  it("refuses signed-out, member and outsider callers; owner updates settings", async () => {
    const s = await setup();
    const input = { slug: s.workspace.slug, name: "Renamed", iconKey: null };
    expect((await updateWorkspaceSettingsAction(input)).ok).toBe(false);

    await signInAs(s.member.id);
    expect((await updateWorkspaceSettingsAction(input)).ok).toBe(false);

    await signInAs(s.outsider.id);
    expect((await updateWorkspaceSettingsAction(input)).ok).toBe(false);

    await signInAs(s.owner.id);
    const updated = await updateWorkspaceSettingsAction(input);
    expect(updated.ok && updated.data.name).toBe("Renamed");
    expect((await updateWorkspaceSettingsAction({ slug: s.workspace.slug, name: "", iconKey: null })).ok).toBe(false);
  });

  it("member searches workspace members, outsider does not", async () => {
    const s = await setup();
    expect((await searchMembersAction({ workspaceId: s.workspace.id, query: "Owner" })).ok).toBe(false);

    await signInAs(s.outsider.id);
    expect((await searchMembersAction({ workspaceId: s.workspace.id, query: "Owner" })).ok).toBe(false);

    await signInAs(s.member.id);
    const found = await searchMembersAction({ workspaceId: s.workspace.id, query: "Owner" });
    expect(found.ok && found.data.some((row) => row.id === s.owner.id)).toBe(true);
  });

  it("owner changes roles and rejects invalid roles", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const promoted = await changeMemberRoleAction({ slug: s.workspace.slug, userId: s.member.id, role: "owner" });
    expect(promoted.ok && promoted.data.role).toBe("owner");
    expect((await changeMemberRoleAction({ slug: s.workspace.slug, userId: s.member.id, role: "admin" })).ok).toBe(false);
  });
});

describe("status and ticket-type actions", () => {
  it("owner creates, updates, archives, restores and reorders statuses", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const created = await createStatusAction({ slug: s.workspace.slug, name: "Triage", category: "todo" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.data.id;

    const updated = await updateStatusAction({ slug: s.workspace.slug, statusId: id, name: "Intake" });
    expect(updated.ok && updated.data.name).toBe("Intake");

    const archived = await archiveStatusAction({ slug: s.workspace.slug, statusId: id });
    expect(archived.ok).toBe(true);
    const restored = await restoreStatusAction({ slug: s.workspace.slug, statusId: id });
    expect(restored.ok).toBe(true);

    const { listStatuses } = await import("@/lib/workspaces/statuses");
    const current = await listStatuses(
      {
        userId: s.owner.id,
        memberships: new Map([[s.workspace.id, "owner"]]),
        projectRoles: new Map(),
        restrictedProjects: new Set(),
        systemRole: "user",
      },
      s.workspace.id,
    );
    const reordered = await reorderStatusesAction({ slug: s.workspace.slug, orderedIds: current.map((row) => row.id) });
    expect(reordered.ok).toBe(true);
    if (reordered.ok) expect(reordered.data.length).toBe(current.length);
    expect((await createStatusAction({ slug: s.workspace.slug, name: "Bad", category: "unknown" })).ok).toBe(false);
  });

  it("owner creates, updates, archives, restores and reorders types", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const created = await createTypeAction({ slug: s.workspace.slug, name: "Incident", color: "bug", parentRule: "none" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.data.id;

    const updated = await updateTypeAction({ slug: s.workspace.slug, typeId: id, name: "Outage" });
    expect(updated.ok && updated.data.name).toBe("Outage");

    const archived = await archiveTypeAction({ slug: s.workspace.slug, typeId: id });
    expect(archived.ok).toBe(true);
    const restored = await restoreTypeAction({ slug: s.workspace.slug, typeId: id });
    expect(restored.ok).toBe(true);

    const { listTypes } = await import("@/lib/workspaces/ticket-types");
    const current = await listTypes(
      {
        userId: s.owner.id,
        memberships: new Map([[s.workspace.id, "owner"]]),
        projectRoles: new Map(),
        restrictedProjects: new Set(),
        systemRole: "user",
      },
      s.workspace.id,
    );
    const reordered = await reorderTypesAction({ slug: s.workspace.slug, orderedIds: current.map((row) => row.id) });
    expect(reordered.ok).toBe(true);
    if (reordered.ok) expect(reordered.data.length).toBe(current.length);
    expect((await createTypeAction({ slug: s.workspace.slug, name: "Bad", parentRule: "nope" })).ok).toBe(false);
  });

  it("owner sets status transitions; members and outsiders are refused", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const type = await createTypeAction({ slug: s.workspace.slug, name: "Task", parentRule: "none" });
    const from = await createStatusAction({ slug: s.workspace.slug, name: "Open", category: "todo" });
    const to = await createStatusAction({ slug: s.workspace.slug, name: "Done", category: "done" });
    if (!type.ok || !from.ok || !to.ok) throw new Error("setup failed");
    const input = { slug: s.workspace.slug, typeId: type.data.id, transitions: [{ fromStatusId: from.data.id, toStatusId: to.data.id }] };

    await signInAs(s.member.id);
    expect((await setTransitionsAction(input)).ok).toBe(false);
    await signInAs(s.outsider.id);
    expect((await setTransitionsAction(input)).ok).toBe(false);

    await signInAs(s.owner.id);
    const set = await setTransitionsAction(input);
    expect(set.ok && set.data.length).toBe(1);
  });
});
