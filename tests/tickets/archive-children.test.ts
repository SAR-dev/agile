import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { tickets as I, ticketEvents, ticketLinks } from "@/db/schema/tickets";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { create } from "@/lib/tickets/create";
import { declineTriage, mergeTriageDuplicate } from "@/lib/tickets/triage";
import { archive, restoreTicket } from "@/lib/tickets/update";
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
  const ctx = await loadCtxForUser(owner.id);
  const make = (title: string, type = "task", parentId?: string) =>
    create(ctx, workspace.id, { projectKey: "ENG", title, type, ...(parentId ? { parentId } : {}) });
  const row = async (id: string) => (await db.select().from(I).where(eq(I.id, id)))[0];
  return { workspace, ctx, make, row };
}

const toTriage = (id: string) => db.update(I).set({ inTriage: true }).where(eq(I.id, id));
const refused = { key: "ticketHasSubtasks" };

beforeEach(async () => {
  await resetTestDb();
});

describe("archiving a ticket with children", () => {
  it("detaches non-subtask children and records the old parent", async () => {
    const s = await setup();
    const epic = await s.make("Epic", "epic");
    const story = await s.make("Story", "task", epic.id);
    await archive(s.ctx, s.workspace.id, epic.key);

    expect((await s.row(story.id))?.parentId).toBeNull();
    expect((await s.row(story.id))?.deletedAt).toBeNull();
    const events = await db
      .select()
      .from(ticketEvents)
      .where(and(eq(ticketEvents.ticketId, story.id), eq(ticketEvents.type, "field_changed")));
    expect(events.map((event) => event.payload)).toContainEqual({ field: "parentId", from: epic.id, to: null });
  });

  it("refuses while a live subtask exists, then allows it", async () => {
    const s = await setup();
    const task = await s.make("Task");
    const sub = await s.make("Sub", "subtask", task.id);
    await expect(archive(s.ctx, s.workspace.id, task.key)).rejects.toMatchObject(refused);
    expect((await s.row(task.id))?.deletedAt).toBeNull();

    await archive(s.ctx, s.workspace.id, sub.key);
    await archive(s.ctx, s.workspace.id, task.key);
    expect((await s.row(task.id))?.deletedAt).not.toBeNull();
  });

  it("applies the same rule to triage decline and merge, leaving no link behind", async () => {
    const s = await setup();
    const task = await s.make("Task");
    await s.make("Sub", "subtask", task.id);
    const other = await s.make("Other");
    await toTriage(task.id);

    await expect(declineTriage(s.ctx, s.workspace.id, task.key)).rejects.toMatchObject(refused);
    await expect(mergeTriageDuplicate(s.ctx, s.workspace.id, task.key, other.key)).rejects.toMatchObject(refused);
    expect((await s.row(task.id))?.deletedAt).toBeNull();
    expect(await db.select().from(ticketLinks)).toHaveLength(0);
  });

  it("detaches children when triage declines the parent", async () => {
    const s = await setup();
    const epic = await s.make("Epic", "epic");
    const story = await s.make("Story", "task", epic.id);
    await toTriage(epic.id);
    await declineTriage(s.ctx, s.workspace.id, epic.key);
    expect((await s.row(story.id))?.parentId).toBeNull();
  });
});

describe("restoring a child of an archived ticket", () => {
  it("refuses a subtask until its parent is restored", async () => {
    const s = await setup();
    const task = await s.make("Task");
    const sub = await s.make("Sub", "subtask", task.id);
    await archive(s.ctx, s.workspace.id, sub.key);
    await archive(s.ctx, s.workspace.id, task.key);

    await expect(restoreTicket(s.ctx, s.workspace.id, sub.key)).rejects.toMatchObject({ key: "ticketParentArchived" });
    await restoreTicket(s.ctx, s.workspace.id, task.key);
    expect((await restoreTicket(s.ctx, s.workspace.id, sub.key)).parentId).toBe(task.id);
  });

  it("brings another child back detached", async () => {
    const s = await setup();
    const epic = await s.make("Epic", "epic");
    const story = await s.make("Story", "task", epic.id);
    await archive(s.ctx, s.workspace.id, story.key);
    await archive(s.ctx, s.workspace.id, epic.key);
    expect((await restoreTicket(s.ctx, s.workspace.id, story.key)).parentId).toBeNull();
  });
});
