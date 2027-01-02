import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ticketWatchers } from "@/db/schema/tickets";
import { create as createComment } from "@/lib/comments/mutations";
import type { Ctx } from "@/lib/permissions/can";
import { cloneTicket } from "@/lib/tickets/clone";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { setWatcher, toggleWatcher, update } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner One" });
  const member = await createUser({ name: "Member Two" });
  const third = await createUser({ name: "Third Three", email: "third@example.test" });
  const fourth = await createUser({ name: "Fourth Four", email: "fourth@example.test" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  for (const user of [member, third, fourth]) {
    await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  }
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  void project;
  const ctxFor = (userId: string): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, third, fourth, workspace, ownerCtx: ctxFor(owner.id), memberCtx: ctxFor(member.id), ctxFor };
}

beforeEach(async () => {
  await resetTestDb();
});

const reasonOf = (detail: { watchers: { id: string; reason: string }[] }, userId: string) =>
  detail.watchers.find((watcher) => watcher.id === userId)?.reason;

describe("watch reasons (F5)", () => {
  it("attributes reporter, assignee and manual watchers at creation", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Watched ticket",
      type: "task",
      assigneeId: s.member.id,
      watcherIds: [s.third.id],
    });
    expect(reasonOf(created, s.owner.id)).toBe("reporter");
    expect(reasonOf(created, s.member.id)).toBe("assignee");
    expect(reasonOf(created, s.third.id)).toBe("manual");
  });

  it("commenting records commenter, mentions record mentioned; first reason wins", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Discussed",
      type: "task",
      assigneeId: s.member.id,
    });

    // Mention resolution is case-insensitive for both emails and names.
    await createComment(s.memberCtx, s.workspace.id, created.key, { body: "hi @FOURTH@EXAMPLE.TEST look" });
    await createComment(s.fourth ? s.ctxFor(s.fourth.id) : s.ownerCtx, s.workspace.id, created.key, { body: "thanks" });

    const detail = await getByKey(s.ownerCtx, s.workspace.id, created.key);
    expect(reasonOf(detail, s.fourth.id)).toBe("mentioned");
    expect(reasonOf(detail, s.member.id)).toBe("assignee");
    expect(reasonOf(detail, s.owner.id)).toBe("reporter");
  });

  it("manual toggle and set-watcher record manual; assignee change records assignee for new watchers", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Toggle me", type: "task" });

    const toggled = await toggleWatcher(s.ctxFor(s.third.id), s.workspace.id, created.key);
    expect(reasonOf(toggled, s.third.id)).toBe("manual");

    const assigned = await update(s.ownerCtx, s.workspace.id, created.key, { assigneeId: s.fourth.id });
    expect(reasonOf(assigned, s.fourth.id)).toBe("assignee");

    const set = await setWatcher(s.ownerCtx, s.workspace.id, created.key, s.member.id, true);
    expect(reasonOf(set, s.member.id)).toBe("manual");

    // Re-assigning an existing manual watcher does not rewrite their reason.
    const reassigned = await update(s.ownerCtx, s.workspace.id, created.key, { assigneeId: s.third.id });
    expect(reasonOf(reassigned, s.third.id)).toBe("manual");
  });

  it("clone preserves source watch reasons", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Cloned watched",
      type: "task",
      assigneeId: s.member.id,
      watcherIds: [s.third.id],
    });
    await toggleWatcher(s.ctxFor(s.fourth.id), s.workspace.id, created.key);

    const cloned = await cloneTicket(s.ownerCtx, s.workspace.id, created.key);
    const sourceReasons = new Map(created.watchers.map((watcher) => [watcher.id, watcher.reason]));
    sourceReasons.set(s.fourth.id, "manual");
    for (const [userId, reason] of sourceReasons) {
      expect(reasonOf(cloned, userId)).toBe(reason);
    }
  });

  it("clone by another user makes the cloner the reporter and demotes the old reporter to manual", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Cloned by member", type: "task" });
    const cloned = await cloneTicket(s.ctxFor(s.member.id), s.workspace.id, created.key);
    expect(reasonOf(cloned, s.member.id)).toBe("reporter");
    expect(reasonOf(cloned, s.owner.id)).toBe("manual");
  });

  it("rows inserted without a reason default to manual", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Legacy row", type: "task" });
    await db.insert(ticketWatchers).values({ ticketId: created.id, userId: s.member.id });
    const detail = await getByKey(s.ownerCtx, s.workspace.id, created.key);
    expect(reasonOf(detail, s.member.id)).toBe("manual");
  });
});
