import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  archiveNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  notificationBellAction,
  notificationCountsAction,
  snoozeNotificationAction,
} from "@/app/actions/notifications";
import { db } from "@/db";
import { notifications } from "@/db/schema/notifications";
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

describe("notification actions", () => {
  it("requires a session and workspace membership", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    expect((await notificationBellAction({ ws: workspace.slug })).ok).toBe(false);
    expect((await notificationCountsAction({ ws: workspace.slug })).ok).toBe(false);
    expect((await markAllNotificationsReadAction({ workspaceId: workspace.id })).ok).toBe(false);
  });

  it("reads bell, counts, marks read, snoozes and archives", async () => {
    const owner = await createUser();
    const member = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
    const [row] = await db.insert(notifications).values({ userId: owner.id, workspaceId: workspace.id, type: "mentioned" }).returning();
    if (!row) throw new Error("no notification");
    await signInAs(owner.id);

    const bell = await notificationBellAction({ ws: workspace.slug });
    expect(bell.ok).toBe(true);
    if (bell.ok) expect(bell.data.unreadCount).toBe(1);

    const counts = await notificationCountsAction({ ws: workspace.slug });
    expect(counts.ok).toBe(true);
    if (counts.ok) expect(counts.data.unread).toBe(1);

    const until = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    expect((await snoozeNotificationAction({ workspaceId: workspace.id, id: row.id, until })).ok).toBe(true);
    expect((await archiveNotificationAction({ workspaceId: workspace.id, id: row.id, archived: true })).ok).toBe(true);
    expect((await markNotificationReadAction({ workspaceId: workspace.id, id: row.id })).ok).toBe(true);
    expect((await markAllNotificationsReadAction({ workspaceId: workspace.id })).ok).toBe(true);

    await signInAs(member.id);
    expect((await markNotificationReadAction({ workspaceId: workspace.id, id: row.id })).ok).toBe(false);
  });
});
