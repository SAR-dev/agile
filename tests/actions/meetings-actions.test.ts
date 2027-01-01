import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addActionItemAction,
  archiveMeetingAction,
  createMeetingAction,
  deleteActionItemAction,
  listMeetingsAction,
  restoreMeetingAction,
  setActionItemDoneAction,
  updateActionItemAction,
  updateMeetingAction,
} from "@/app/actions/meetings";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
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
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "en", getTranslations: async () => (key: string) => key }));
vi.mock("pg-boss", () => ({
  default: class {
    async start() {}
    async createQueue() {}
    async send() {
      return "job-1";
    }
  },
}));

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
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  await createSpace(ownerCtx, workspace.id, { key: "DOCS", name: "Docs" });
  return { owner, member, outsider, workspace, project, ownerCtx, ctxFor };
}

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("meeting actions", () => {
  it("refuses signed-out and outsider callers without writing", async () => {
    const s = await setup();
    const input = { workspaceId: s.workspace.id, spaceKey: "DOCS", title: "Planning", meetingDate: "2026-12-16" };
    expect((await createMeetingAction(input)).ok).toBe(false);

    await signInAs(s.outsider.id);
    expect((await createMeetingAction(input)).ok).toBe(false);
    expect((await listMeetingsAction({ workspaceId: s.workspace.id, scope: "upcoming" })).ok).toBe(false);
    expect(await db.select().from(meetings)).toEqual([]);
  });

  it("owner and member drive the meeting lifecycle through actions", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    const created = await createMeetingAction({
      workspaceId: s.workspace.id,
      projectKey: "ENG",
      spaceKey: "DOCS",
      title: "Sprint planning",
      meetingDate: "2027-06-16",
      attendeeIds: [s.member.id],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const meeting = created.data;

    await signInAs(s.member.id);
    const listed = await listMeetingsAction({ workspaceId: s.workspace.id, scope: "upcoming" });
    expect(listed.ok && listed.data.items.some((item) => item.id === meeting.id)).toBe(true);

    const withItem = await addActionItemAction({ workspaceId: s.workspace.id, meetingId: meeting.id, label: "Follow up" });
    expect(withItem.ok).toBe(true);
    if (!withItem.ok) return;
    const item = withItem.data.actionItems[0];
    if (!item) throw new Error("setup failed");

    const renamed = await updateActionItemAction({
      workspaceId: s.workspace.id,
      meetingId: meeting.id,
      actionItemId: item.id,
      label: "Follow up Friday",
    });
    expect(renamed.ok && renamed.data.actionItems[0]?.label).toBe("Follow up Friday");

    const done = await setActionItemDoneAction({ workspaceId: s.workspace.id, meetingId: meeting.id, actionItemId: item.id, done: true });
    expect(done.ok).toBe(true);

    const removed = await deleteActionItemAction({ workspaceId: s.workspace.id, meetingId: meeting.id, actionItemId: item.id });
    expect(removed.ok && removed.data.actionItems).toEqual([]);

    await signInAs(s.owner.id);
    const updated = await updateMeetingAction({ workspaceId: s.workspace.id, meetingId: meeting.id, title: "Planning (renamed)" });
    expect(updated.ok && updated.data.title).toBe("Planning (renamed)");

    const archived = await archiveMeetingAction({ workspaceId: s.workspace.id, meetingId: meeting.id });
    expect(archived.ok).toBe(true);
    const restored = await restoreMeetingAction({ workspaceId: s.workspace.id, meetingId: meeting.id });
    expect(restored.ok).toBe(true);
  });

  it("rejects invalid input without writing", async () => {
    const s = await setup();
    await signInAs(s.owner.id);
    expect((await createMeetingAction({ workspaceId: s.workspace.id, title: "No space" })).ok).toBe(false);
    expect((await addActionItemAction({ workspaceId: s.workspace.id, meetingId: "nope", label: "X" })).ok).toBe(false);
    expect(await db.select().from(meetings)).toEqual([]);
  });
});
