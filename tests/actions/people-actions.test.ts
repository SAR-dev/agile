import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addLeaveAction, checkAvailabilityAction, removeLeaveAction } from "@/app/actions/people";
import { db } from "@/db";
import { memberLeave } from "@/db/schema/leave";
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

describe("people actions", () => {
  it("refuses signed-out callers and outsiders", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const input = { workspaceId: workspace.id, startsOn: "2027-02-01", endsOn: "2027-02-02" };

    expect((await addLeaveAction(input)).ok).toBe(false);
    await signInAs(stranger.id);
    expect((await addLeaveAction(input)).ok).toBe(false);
    expect(
      (await checkAvailabilityAction({ workspaceId: workspace.id, userIds: [], date: "2027-02-01", startsAt: null, durationMinutes: 30 }))
        .ok,
    ).toBe(false);
  });

  it("adds, checks and removes the caller's own leave", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await signInAs(owner.id);

    expect((await addLeaveAction({ workspaceId: workspace.id, startsOn: "2027-02-05", endsOn: "2027-02-01" })).ok).toBe(false);
    expect((await addLeaveAction({ workspaceId: workspace.id, startsOn: "2027-02-01", endsOn: "2027-02-02" })).ok).toBe(true);

    const availability = await checkAvailabilityAction({
      workspaceId: workspace.id,
      userIds: [owner.id],
      date: "2027-02-01",
      startsAt: "2027-02-01T10:00:00.000Z",
      durationMinutes: 30,
    });
    expect(availability.ok).toBe(true);
    if (availability.ok) expect(availability.data[owner.id]).toBe("leave");

    const [leave] = await db.select({ id: memberLeave.id }).from(memberLeave).where(eq(memberLeave.workspaceId, workspace.id));
    expect(leave).toBeTruthy();
    if (leave) expect((await removeLeaveAction({ workspaceId: workspace.id, leaveId: leave.id })).ok).toBe(true);
    expect((await removeLeaveAction({ workspaceId: workspace.id, leaveId: crypto.randomUUID() })).ok).toBe(false);
  });
});
