import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPlaceAction, setPlaceArchivedAction, updatePlaceAction } from "@/app/actions/places";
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

describe("place actions", () => {
  it("refuses signed-out callers and outsiders", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const input = { workspaceId: workspace.id, name: "Boardroom", capacity: 6, note: null };

    expect((await createPlaceAction(input)).ok).toBe(false);
    await signInAs(stranger.id);
    expect((await createPlaceAction(input)).ok).toBe(false);
    expect((await setPlaceArchivedAction({ workspaceId: workspace.id, placeId: crypto.randomUUID(), archived: true })).ok).toBe(false);
  });

  it("lets owners create, update and archive places, and refuses invalid input", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    await signInAs(owner.id);

    expect((await createPlaceAction({ workspaceId: workspace.id, name: "", capacity: null, note: null })).ok).toBe(false);
    const created = await createPlaceAction({ workspaceId: workspace.id, name: "Boardroom", capacity: 6, note: "TV" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const placeId = created.data.id;
    expect(created.data.name).toBe("Boardroom");

    expect((await createPlaceAction({ workspaceId: workspace.id, name: "Boardroom", capacity: 2, note: null })).ok).toBe(false);

    const updated = await updatePlaceAction({ workspaceId: workspace.id, placeId, name: "Boardroom 2", capacity: 8, note: null });
    expect(updated.ok).toBe(true);
    if (updated.ok) expect(updated.data.name).toBe("Boardroom 2");

    // Members cannot manage places.
    await signInAs(member.id);
    expect((await updatePlaceAction({ workspaceId: workspace.id, placeId, name: "Nope", capacity: 1, note: null })).ok).toBe(false);
    expect((await setPlaceArchivedAction({ workspaceId: workspace.id, placeId, archived: true })).ok).toBe(false);

    await signInAs(owner.id);
    const archived = await setPlaceArchivedAction({ workspaceId: workspace.id, placeId, archived: true });
    expect(archived.ok).toBe(true);
    if (archived.ok) expect(archived.data.archived).toBe(true);
  });
});
