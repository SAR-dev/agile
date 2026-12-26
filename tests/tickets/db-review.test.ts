import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { meetingActionItems } from "@/db/schema/meetings";
import { sprintTicketHistory as H } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { pages } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import { addActionItem } from "@/lib/meetings/action-items";
import { createMeeting } from "@/lib/meetings/meeting-pages";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { globalSearch } from "@/lib/search/service";
import { completeSprint, createSprint, startSprint } from "@/lib/sprints/lifecycle";
import { create } from "@/lib/tickets/create";
import { listTickets } from "@/lib/tickets/read-model-list";
import { archive, restoreTicket, update } from "@/lib/tickets/update";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { createType } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctx = await loadCtxForUser(owner.id);
  const make = (title: string, extra: { type?: string; parentId?: string; sprintId?: string; projectKey?: string } = {}) =>
    create(ctx, workspace.id, { projectKey: "ENG", title, type: "task", ...extra });
  const sprint = (name: string) => createSprint(ctx, workspace.id, "ENG", { name });
  const row = async (id: string) => (await db.select().from(I).where(eq(I.id, id)))[0];
  return { ctx, workspace, make, sprint, row };
}

/** The database error behind a failed query. */
const causeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "accepted",
    (error: { cause?: Error; message: string }) => error.cause?.message ?? error.message,
  );

beforeEach(async () => {
  await resetTestDb();
});

describe("4: type changes respect children", () => {
  it("rejects a type that cannot hold the children, in the service and the database", async () => {
    const s = await setup();
    const story = await s.make("Story", { type: "story" });
    await s.make("Sub", { type: "subtask", parentId: story.id });
    await expect(update(s.ctx, s.workspace.id, story.key, { type: "epic" })).rejects.toBeInstanceOf(ValidationError);
    const raw = db.execute(
      sql`update tickets set type_id = (select id from ticket_types where key = 'epic' and workspace_id = ${s.workspace.id}) where id = ${story.id}`,
    );
    expect(await causeOf(raw)).toContain("children");
    await update(s.ctx, s.workspace.id, story.key, { type: "bug" });
  });

  it("does not restore a child its parent can no longer hold", async () => {
    const s = await setup();
    const story = await s.make("Story", { type: "story" });
    const sub = await s.make("Sub", { type: "subtask", parentId: story.id });
    await archive(s.ctx, s.workspace.id, sub.key);
    await update(s.ctx, s.workspace.id, story.key, { type: "epic" });
    await expect(restoreTicket(s.ctx, s.workspace.id, sub.key)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("5: ranks stay distinct", () => {
  it("does not reuse a deleted rank, and separates a client-supplied tie", async () => {
    const s = await setup();
    const a = await s.make("A");
    const b = await s.make("B");
    await archive(s.ctx, s.workspace.id, b.key);
    const c = await s.make("C");
    await restoreTicket(s.ctx, s.workspace.id, b.key);
    await update(s.ctx, s.workspace.id, c.key, { rank: (await s.row(a.id))?.rank });
    const ranks = await Promise.all([a, b, c].map(async (t) => (await s.row(t.id))?.rank));
    expect(new Set(ranks).size).toBe(3);
  });

  it("pages through tied ranks with beforeId", async () => {
    const s = await setup();
    for (const title of ["A", "B", "C"]) await s.make(title);
    await db.update(I).set({ rank: "a1" });
    const seen: string[] = [];
    let cursor: { before?: string; beforeId?: string } = {};
    for (let page = 0; page < 3; page += 1) {
      const [item] = await listTickets(s.ctx, s.workspace.id, "ENG", { limit: 1, ...cursor });
      if (!item) break;
      seen.push(item.id);
      cursor = { before: "a1", beforeId: item.id };
    }
    expect(new Set(seen).size).toBe(3);
  });
});

describe("6: search by key and text", () => {
  it("finds a ticket by key in global search and project lists", async () => {
    const s = await setup();
    const a = await s.make("Alpha");
    await s.make("Beta");
    const hits = await globalSearch(s.ctx, s.workspace.id, { q: a.key.toLowerCase() });
    expect(hits.tickets.map((t) => t.id)).toEqual([a.id]);
    const listed = await listTickets(s.ctx, s.workspace.id, "ENG", { search: a.key });
    expect(listed.map((t) => t.id)).toEqual([a.id]);
  });
});

describe("7: concurrent re-parenting", () => {
  it("cannot create a cycle", async () => {
    const s = await setup();
    const { key: type } = await createType(s.ctx, s.workspace.id, { name: "Free", parentRule: "any" });
    for (let round = 0; round < 5; round += 1) {
      const a = await s.make("A", { type });
      const b = await s.make("B", { type });
      const results = await Promise.allSettled([
        update(s.ctx, s.workspace.id, a.key, { parentId: b.id }),
        update(s.ctx, s.workspace.id, b.key, { parentId: a.id }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    }
  });
});

describe("8: project and workspace consistency", () => {
  it("rejects cross-project and cross-workspace references written directly", async () => {
    const s = await setup();
    const a = await s.make("A");
    const sprint = await createSprint(s.ctx, s.workspace.id, "OPS", { name: "Ops" });
    expect(await causeOf(db.update(I).set({ sprintId: sprint.id }).where(eq(I.id, a.id)))).toContain("tickets_sprint_same_project");
    const label = db.execute(
      sql`with l as (insert into labels (project_id, name, color) select id, 'x', 'bug' from projects where key = 'OPS' returning id)
          insert into ticket_labels (ticket_id, label_id) select ${a.id}, id from l`,
    );
    expect(await causeOf(label)).toContain("label must belong");
    const other = await setup2();
    const status = db.execute(
      sql`update tickets set status_id = (select id from statuses where workspace_id = ${other} limit 1) where id = ${a.id}`,
    );
    expect(await causeOf(status)).toContain("workspace");
  });
});

async function setup2() {
  const owner = await createUser({ name: "Other" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx = await loadCtxForUser(owner.id);
  await create(ctx, workspace.id, { projectKey: "ENG", title: "Seed", type: "task" });
  return workspace.id;
}

describe("N3: completed sprints take no tickets", () => {
  it("accepts planned, rejects completed, and does not inherit a completed one", async () => {
    const s = await setup();
    const one = await s.sprint("One");
    const parent = await s.make("Parent", { sprintId: one.id });
    await startSprint(s.ctx, s.workspace.id, "ENG", one.id);
    await update(s.ctx, s.workspace.id, parent.key, { status: "done" });
    await completeSprint(s.ctx, s.workspace.id, "ENG", one.id, { destination: "backlog" });
    await expect(s.make("New", { sprintId: one.id })).rejects.toBeInstanceOf(ValidationError);
    const loose = await s.make("Loose");
    await expect(update(s.ctx, s.workspace.id, loose.key, { sprintId: one.id })).rejects.toBeInstanceOf(ValidationError);
    const sub = await s.make("Sub", { type: "subtask", parentId: parent.id });
    expect((await s.row(sub.id))?.sprintId).toBeNull();
  });
});

describe("N4: completion races with ticket updates", () => {
  it("keeps history consistent with the ticket's sprint", async () => {
    const s = await setup();
    for (let round = 0; round < 5; round += 1) {
      const from = await s.sprint(`From ${round}`);
      const to = await s.sprint(`To ${round}`);
      const other = await s.sprint(`Other ${round}`);
      const moved = await s.make("Moved", { sprintId: from.id });
      const kept = await s.make("Kept", { sprintId: from.id });
      await startSprint(s.ctx, s.workspace.id, "ENG", from.id);
      await Promise.all([
        completeSprint(s.ctx, s.workspace.id, "ENG", from.id, { destination: "next_sprint", nextSprintId: to.id }),
        update(s.ctx, s.workspace.id, moved.key, { sprintId: other.id }),
        update(s.ctx, s.workspace.id, kept.key, { status: "done" }),
      ]);
      for (const ticket of [moved, kept]) {
        const rows = await db.select().from(H).where(eq(H.ticketId, ticket.id));
        const open = rows.filter((r) => r.removedAt === null);
        const sprintId = (await s.row(ticket.id))?.sprintId;
        // A done ticket stays in its finished sprint, with no open history.
        if (sprintId === from.id) expect(open).toHaveLength(0);
        else expect(open.map((r) => r.sprintId)).toEqual([sprintId]);
      }
    }
  });
});

describe("N6: other rank allocators", () => {
  it("does not give a new page the rank of a deleted sibling", async () => {
    const s = await setup();
    const space = await createSpace(s.ctx, s.workspace.id, { key: "DOC", name: "Docs" });
    const add = (title: string) => createPage(s.ctx, s.workspace.id, space.key, { title, parentId: null });
    await add("A");
    const b = await add("B");
    await db.update(pages).set({ deletedAt: new Date() }).where(eq(pages.id, b.id));
    const c = await add("C");
    const rankOf = async (id: string) => (await db.select().from(pages).where(eq(pages.id, id)))[0]?.rank;
    expect(await rankOf(c.id)).not.toBe(await rankOf(b.id));
  });

  it("gives concurrent meeting action items distinct ranks", async () => {
    const s = await setup();
    const space = await createSpace(s.ctx, s.workspace.id, { key: "MTG", name: "Meetings" });
    const meeting = await createMeeting(s.ctx, s.workspace.id, {
      title: "Sync",
      spaceKey: space.key,
      meetingDate: "2026-12-25",
      attendeeIds: [],
    });
    await Promise.all(["1", "2", "3", "4", "5"].map((label) => addActionItem(s.ctx, s.workspace.id, { meetingId: meeting.id, label })));
    const rows = await db.select().from(meetingActionItems).where(eq(meetingActionItems.meetingId, meeting.id));
    expect(new Set(rows.map((row) => row.rank)).size).toBe(rows.length);
    expect(rows.length).toBeGreaterThanOrEqual(5);
  });
});
