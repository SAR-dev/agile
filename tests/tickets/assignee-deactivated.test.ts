import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { users } from "@/db/schema/identity";
import { meetingActionItems } from "@/db/schema/meetings";
import { tickets } from "@/db/schema/tickets";
import { createRule } from "@/lib/automations/service";
import { ValidationError } from "@/lib/errors";
import { addActionItem, createMeeting, createTicketFromActionItem, updateActionItem } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { updateSettings } from "@/lib/projects/service";
import { cloneTicket } from "@/lib/tickets/clone";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const gone = await createUser({ name: "Gone" });
  const other = await createUser({ name: "Other" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: gone.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: other.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const apiCtx: Ctx = { ...ctx, apiTokenId: "token-1", apiWorkspaceId: workspace.id, apiScopes: ["write"] };
  const deactivate = () => db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, gone.id));
  const make = (title: string, assigneeId?: string) =>
    create(ctx, workspace.id, { projectKey: "ENG", title, type: "task", ...(assigneeId ? { assigneeId } : {}) });
  return { owner, gone, other, workspace, project, ctx, apiCtx, deactivate, make };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("a deactivated assignee picked by hand", () => {
  it("is rejected on create and on change", async () => {
    const s = await setup();
    const open = await s.make("Open");
    await s.deactivate();
    await expect(s.make("New", s.gone.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(update(s.ctx, s.workspace.id, open.key, { assigneeId: s.gone.id })).rejects.toMatchObject({
      fields: { assigneeId: "deactivated" },
    });
  });

  it("does not block other edits of a ticket they already hold", async () => {
    const s = await setup();
    const held = await s.make("Held", s.gone.id);
    await s.deactivate();
    const saved = await update(s.ctx, s.workspace.id, held.key, { title: "Renamed", assigneeId: s.gone.id });
    expect(saved.assignee?.id).toBe(s.gone.id);
  });
});

describe("indirect assignment of a deactivated person", () => {
  it("clone: the copy is unassigned", async () => {
    const s = await setup();
    const source = await s.make("Source", s.gone.id);
    await s.deactivate();
    const copy = await cloneTicket(s.ctx, s.workspace.id, source.key);
    expect(copy.assignee).toBeNull();
  });

  it("automation assign: skips the step, keeps the assignee and runs the rest", async () => {
    const s = await setup();
    await createRule(s.ctx, s.workspace.id, {
      name: "assign",
      trigger: "ticket.created",
      conditions: [],
      actions: [
        { type: "assign", assigneeId: s.gone.id },
        { type: "set_field", field: "priority", value: "highest" },
      ],
    });
    await s.deactivate();
    const ticket = await s.make("Story", s.other.id);
    const saved = await getByKey(s.ctx, s.workspace.id, ticket.key);
    expect(saved.assignee?.id).toBe(s.other.id);
    expect(saved.priority).toBe("highest");
    const [run] = await db.select().from(automationRuns);
    const detail = run?.detail as { actions: { ok: boolean }[] } | undefined;
    expect(detail?.actions.map((action) => action.ok)).toEqual([true, true]);
  });

  it("automation create ticket: creates it unassigned", async () => {
    const s = await setup();
    await createRule(s.ctx, s.workspace.id, {
      name: "follow up",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "story" }],
      actions: [{ type: "create_ticket", ticketType: "task", title: "Follow up", assigneeId: s.gone.id }],
    });
    await s.deactivate();
    await create(s.ctx, s.workspace.id, { projectKey: "ENG", title: "Story", type: "story" });
    const [follow] = await db.select().from(tickets).where(eq(tickets.title, "Follow up"));
    expect(follow).toMatchObject({ assigneeId: null });
  });

  it("API triage: takes the next active person and keeps the turns even", async () => {
    const s = await setup();
    await updateSettings(s.ctx, s.workspace.id, "ENG", {
      triageEnabled: true,
      triageAssigneeIds: [s.owner.id, s.gone.id, s.other.id],
    });
    await s.deactivate();
    const picked: (string | undefined)[] = [];
    for (const title of ["One", "Two", "Three", "Four"]) {
      const ticket = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title, type: "task" });
      picked.push(ticket.assignee?.id);
    }
    expect(picked).toEqual([s.owner.id, s.other.id, s.owner.id, s.other.id]);
  });

  it("API triage: leaves the ticket unassigned when nobody is active", async () => {
    const s = await setup();
    await updateSettings(s.ctx, s.workspace.id, "ENG", { triageEnabled: true, triageAssigneeIds: [s.gone.id] });
    await s.deactivate();
    const ticket = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title: "Incoming", type: "task" });
    expect(ticket.assignee).toBeNull();
    expect(ticket.inTriage).toBe(true);
  });

  it("meeting action item: converts unassigned", async () => {
    const s = await setup();
    const { meeting, item } = await meetingWithItem(s);
    await s.deactivate();
    const converted = await createTicketFromActionItem(s.ctx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id });
    expect(converted.assigneeDropped).toBe(true);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.title, "Task"));
    expect(ticket).toMatchObject({ assigneeId: null });
  });
});

async function meetingWithItem(s: Awaited<ReturnType<typeof setup>>) {
  await createSpace(s.ctx, s.workspace.id, { key: "DOCS", name: "Docs" });
  const meeting = await createMeeting(s.ctx, s.workspace.id, {
    projectKey: "ENG",
    spaceKey: "DOCS",
    title: "Planning",
    meetingDate: "2026-12-28",
    attendeeIds: [],
  });
  const added = await addActionItem(s.ctx, s.workspace.id, { meetingId: meeting.id, label: "Task", assigneeId: s.gone.id });
  const item = added.actionItems[0];
  if (!item) throw new Error("action item missing");
  return { meeting, item };
}

describe("editing a meeting action item", () => {
  it("keeps an unchanged deactivated assignee and rejects choosing one", async () => {
    const s = await setup();
    const { meeting, item } = await meetingWithItem(s);
    const second = (await addActionItem(s.ctx, s.workspace.id, { meetingId: meeting.id, label: "Second" })).actionItems[1];
    if (!second) throw new Error("action item missing");
    await s.deactivate();
    const saved = await updateActionItem(s.ctx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: item.id,
      label: "Renamed",
      assigneeId: s.gone.id,
    });
    expect(saved.actionItems[0]).toMatchObject({ label: "Renamed", assignee: { id: s.gone.id } });
    await expect(
      updateActionItem(s.ctx, s.workspace.id, { meetingId: meeting.id, actionItemId: second.id, assigneeId: s.gone.id }),
    ).rejects.toBeInstanceOf(ValidationError);
    const [stored] = await db.select().from(meetingActionItems).where(eq(meetingActionItems.id, second.id));
    expect(stored?.assigneeId).toBeNull();
  });
});
