import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import { memberships } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { create } from "@/lib/tickets/create";
import { update } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx = await loadCtxForUser(owner.id);
  const make = (title: string, extra: { type?: string; parentId?: string; assigneeId?: string } = {}) =>
    create(ctx, workspace.id, { projectKey: "ENG", title, type: "task", ...extra });
  return { owner, member, workspace, ctx, make };
}

/** A child left under a deleted parent; archiving no longer produces this, older rows and imports can. */
const markDeleted = (id: string) => db.update(I).set({ deletedAt: new Date() }).where(eq(I.id, id));

beforeEach(async () => {
  await resetTestDb();
});

describe("children of a deleted parent stay editable", () => {
  it.each([
    ["task", "epic"],
    ["subtask", "task"],
  ])("edits a %s whose %s parent was deleted", async (childType, parentType) => {
    const s = await setup();
    const parent = await s.make("Parent", { type: parentType });
    const child = await s.make("Child", { type: childType, parentId: parent.id });
    await markDeleted(parent.id);

    const renamed = await update(s.ctx, s.workspace.id, child.key, { title: "Renamed" });
    expect(renamed.title).toBe("Renamed");
    // Clients may resend the unchanged parent and type.
    const resent = await update(s.ctx, s.workspace.id, child.key, { title: "Again", parentId: parent.id, type: childType });
    expect(resent.title).toBe("Again");
    expect(resent.parentId).toBe(parent.id);
  });

  it("still rejects newly choosing a deleted parent", async () => {
    const s = await setup();
    const parent = await s.make("Parent", { type: "epic" });
    const loose = await s.make("Loose");
    await markDeleted(parent.id);
    await expect(update(s.ctx, s.workspace.id, loose.key, { parentId: parent.id })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("tickets assigned to a removed member stay editable", () => {
  async function removed() {
    const s = await setup();
    const ticket = await s.make("Assigned", { assigneeId: s.member.id });
    // Open tickets are unassigned on removal; done ones keep their assignee.
    await update(s.ctx, s.workspace.id, ticket.key, { status: "done" });
    await db.delete(memberships).where(and(eq(memberships.workspaceId, s.workspace.id), eq(memberships.userId, s.member.id)));
    return { ...s, ticket };
  }

  it("edits other fields and keeps the assignee", async () => {
    const s = await removed();
    await update(s.ctx, s.workspace.id, s.ticket.key, { title: "Renamed" });
    await update(s.ctx, s.workspace.id, s.ticket.key, { title: "Again", assigneeId: s.member.id });
    const [row] = await db.select().from(I).where(eq(I.id, s.ticket.id));
    expect(row).toMatchObject({ title: "Again", assigneeId: s.member.id });
  });

  it("allows reassigning but not assigning a removed member", async () => {
    const s = await removed();
    await update(s.ctx, s.workspace.id, s.ticket.key, { assigneeId: s.owner.id });
    await expect(update(s.ctx, s.workspace.id, s.ticket.key, { assigneeId: s.member.id })).rejects.toBeInstanceOf(ValidationError);
  });
});
