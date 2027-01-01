import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { tickets } from "@/db/schema/tickets";
import { scanDueDateRules } from "@/lib/automations/due-scan";
import { type EvaluableTicket, matchesConditions } from "@/lib/automations/evaluate";
import { AUTOMATION_RECIPES, matchStatusKey } from "@/lib/automations/recipes";
import { createRule, deleteRule, listRules, updateRule } from "@/lib/automations/service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { createStatus } from "@/lib/workspaces/statuses";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: member.id });
  const ctxFor = (userId: string, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    otherWorkspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    outsiderCtx: ctxFor(member.id, "owner", otherWorkspace.id),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("condition evaluation", () => {
  const ticket: EvaluableTicket = {
    status: "in_progress",
    category: "doing",
    type: "bug",
    priority: "high",
    assigneeId: "u1",
    sprintId: null,
    releaseId: null,
    componentId: null,
    dueDate: "2026-12-20",
    title: "Need help",
    labels: ["urgent"],
    labelIds: ["l1"],
    custom: { severity: "High" },
  };

  it("matches eq/neq/contains across fields, labels and custom fields", () => {
    expect(matchesConditions(ticket, [{ field: "type", op: "eq", value: "bug" }])).toBe(true);
    expect(matchesConditions(ticket, [{ field: "category", op: "neq", value: "done" }])).toBe(true);
    expect(matchesConditions(ticket, [{ field: "label", op: "contains", value: "urgent" }])).toBe(true);
    expect(matchesConditions(ticket, [{ field: "label", op: "eq", value: "l1" }])).toBe(true);
    expect(matchesConditions(ticket, [{ field: "custom:severity", op: "eq", value: "High" }])).toBe(true);
    // Text matching is case-insensitive.
    expect(matchesConditions(ticket, [{ field: "title", op: "contains", value: "HELP" }])).toBe(true);
    expect(matchesConditions(ticket, [{ field: "custom:severity", op: "eq", value: "hIgH" }])).toBe(true);
    expect(matchesConditions(ticket, [{ field: "type", op: "eq", value: "task" }])).toBe(false);
    expect(matchesConditions(ticket, [])).toBe(true);
  });
});

describe("automation rules", () => {
  it("manages rules owners-only and validates triggers/actions", async () => {
    const s = await setup();
    const created = await createRule(s.ownerCtx, s.workspace.id, {
      name: "Bug bumps priority",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "bug" }],
      actions: [{ type: "set_field", field: "priority", value: "high" }],
    });
    expect(created).toMatchObject({ name: "Bug bumps priority", enabled: true });

    await expect(
      createRule(s.memberCtx, s.workspace.id, {
        name: "Nope",
        trigger: "ticket.created",
        actions: [{ type: "assign", assigneeId: s.member.id }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listRules(s.outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createRule(s.ownerCtx, s.workspace.id, { name: "Bad", trigger: "exploded", actions: [{ type: "assign", assigneeId: s.member.id }] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createRule(s.ownerCtx, s.workspace.id, { name: "Bad", trigger: "ticket.created", actions: [{ type: "teleport" }] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createRule(s.ownerCtx, s.workspace.id, { name: "Bad", trigger: "ticket.created", actions: [{ type: "set_status" }] }),
    ).rejects.toBeInstanceOf(ValidationError);

    const updated = await updateRule(s.ownerCtx, s.workspace.id, created.id, { enabled: false });
    expect(updated.enabled).toBe(false);
    await deleteRule(s.ownerCtx, s.workspace.id, created.id);
    expect(await listRules(s.ownerCtx, s.workspace.id)).toEqual([]);
  });

  it("fires on ticket creation and sets fields through the normal validation path", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Bugs are high priority",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "bug" }],
      actions: [{ type: "set_field", field: "priority", value: "high" }],
    });

    const bug = await create(s.ownerCtx, s.workspace.id, { title: "Broken", projectKey: "ENG", type: "bug" });
    expect(bug.priority).toBe("high");
    const task = await create(s.ownerCtx, s.workspace.id, { title: "Chore", projectKey: "ENG", type: "task" });
    expect(task.priority).toBe("medium");
  });

  it("fires on status change to assign, and adds comments as the rule owner", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Triage assigns",
      trigger: "ticket.status_changed",
      conditions: [{ field: "status", op: "eq", value: "in_progress" }],
      actions: [{ type: "assign", assigneeId: s.member.id }],
    });
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Welcome tasks",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "task" }],
      actions: [{ type: "add_comment", body: "Welcome aboard" }],
    });

    const created = await create(s.ownerCtx, s.workspace.id, { title: "Tasky", projectKey: "ENG", type: "task" });
    const commentRows = await db.select().from(comments).where(eq(comments.ticketId, created.id));
    expect(commentRows).toHaveLength(1);
    expect(commentRows[0]).toMatchObject({ bodyText: "Welcome aboard", authorId: s.owner.id });

    const updated = await update(s.ownerCtx, s.workspace.id, created.key, { status: "in_progress" });
    expect(updated.assignee?.id).toBe(s.member.id);
  });

  it("does not chain rules (automation writes never re-trigger)", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Start work",
      trigger: "ticket.created",
      conditions: [],
      actions: [{ type: "set_status", status: "in_progress" }],
    });
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Bounce back",
      trigger: "ticket.status_changed",
      conditions: [{ field: "status", op: "eq", value: "in_progress" }],
      actions: [{ type: "set_status", status: "todo" }],
    });

    const created = await create(s.ownerCtx, s.workspace.id, { title: "Loopy", projectKey: "ENG", type: "task" });
    const detail = await getByKey(s.ownerCtx, s.workspace.id, created.key);
    expect(detail.status).toBe("in_progress");
  });

  it("scans due-date rules for tickets inside their window only", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Nudge soon-due tasks",
      trigger: "due_date_approaching",
      conditions: [
        { field: "dueWithinDays", op: "eq", value: 3 },
        { field: "type", op: "eq", value: "task" },
      ],
      actions: [{ type: "add_comment", body: "Due soon" }],
    });

    const today = new Date();
    const inWindow = new Date(today);
    inWindow.setUTCDate(inWindow.getUTCDate() + 2);
    const outWindow = new Date(today);
    outWindow.setUTCDate(outWindow.getUTCDate() + 10);
    const soon = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Soon",
      type: "task",
      dueDate: inWindow.toISOString().slice(0, 10),
    });
    const later = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Later",
      type: "task",
      dueDate: outWindow.toISOString().slice(0, 10),
    });

    const result = await scanDueDateRules(today);
    expect(result.fired).toBe(1);
    const soonComments = await db.select().from(comments).where(eq(comments.ticketId, soon.id));
    const laterComments = await db.select().from(comments).where(eq(comments.ticketId, later.id));
    expect(soonComments).toHaveLength(1);
    expect(laterComments).toHaveLength(0);
  });

  it("dedupes per rule+ticket+due date and refires when the due date moves (A11a)", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Nudge once",
      trigger: "due_date_approaching",
      conditions: [{ field: "dueWithinDays", op: "eq", value: 3 }],
      actions: [{ type: "add_comment", body: "Due soon" }],
    });
    const today = new Date();
    const due = new Date(today);
    due.setUTCDate(due.getUTCDate() + 2);
    const ticket = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Once only",
      type: "task",
      dueDate: due.toISOString().slice(0, 10),
    });
    const comCount = async () => (await db.select().from(comments).where(eq(comments.ticketId, ticket.id))).length;

    expect((await scanDueDateRules(today)).fired).toBe(1);
    expect((await scanDueDateRules(today)).fired).toBe(0);
    expect(await comCount()).toBe(1);

    const moved = new Date(today);
    moved.setUTCDate(moved.getUTCDate() + 1);
    await db
      .update(tickets)
      .set({ dueDate: moved.toISOString().slice(0, 10) })
      .where(eq(tickets.id, ticket.id));
    expect((await scanDueDateRules(today)).fired).toBe(1);
    expect(await comCount()).toBe(2);
  });
});

describe("recipe gallery engines (B5)", () => {
  it("every catalogue recipe passes rule validation", async () => {
    const s = await setup();
    const review = await createStatus(s.ownerCtx, s.workspace.id, { name: "In review", category: "doing" });
    const keys = ["todo", "in_progress", "done", review.key];
    for (const recipe of AUTOMATION_RECIPES) {
      const created = await createRule(s.ownerCtx, s.workspace.id, {
        name: recipe.id,
        trigger: recipe.trigger,
        conditions: recipe.conditions,
        actions: recipe.actions.map((action) =>
          action.type === "set_status" ? { ...action, status: matchStatusKey(String(action.status), keys) } : action,
        ),
        enabled: true,
      });
      expect(created.name).toBe(recipe.id);
    }
    expect(await listRules(s.ownerCtx, s.workspace.id)).toHaveLength(AUTOMATION_RECIPES.length);
  });

  it("assigns new tickets to their reporter via the sentinel", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Assign to creator",
      trigger: "ticket.created",
      conditions: [],
      actions: [{ type: "assign", assigneeId: "reporter" }],
    });
    const created = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Mine", type: "task" });
    expect(created.assignee?.id).toBe(s.member.id);
  });

  it("completes open children when an epic is done", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Epic done cascade",
      trigger: "ticket.status_changed",
      conditions: [
        { field: "category", op: "eq", value: "done" },
        { field: "type", op: "eq", value: "epic" },
      ],
      actions: [{ type: "complete_children" }],
    });
    const epic = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Big epic", type: "epic" });
    const childA = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Child A", parentId: epic.id });
    const childB = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Child B",
      parentId: epic.id,
      status: "done",
    });
    void childB;

    await update(s.ownerCtx, s.workspace.id, epic.key, { status: "done" });
    expect((await getByKey(s.ownerCtx, s.workspace.id, `ENG-${childA.number}`)).category).toBe("done");
  });

  it("rolls subtask estimates up into the parent on creation", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Subtask rollup",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "subtask" }],
      actions: [{ type: "rollup_estimate" }],
    });
    const parent = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Parent story", type: "story" });
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Sub one", type: "subtask", parentId: parent.id, estimate: 4 });
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Sub two", type: "subtask", parentId: parent.id, estimate: 3 });

    const after = await getByKey(s.ownerCtx, s.workspace.id, parent.key);
    expect(after.points).toBe(7);
  });

  it("keeps the parent's own estimate when no subtask is estimated", async () => {
    const s = await setup();
    await createRule(s.ownerCtx, s.workspace.id, {
      name: "Subtask rollup",
      trigger: "ticket.created",
      conditions: [{ field: "type", op: "eq", value: "subtask" }],
      actions: [{ type: "rollup_estimate" }],
    });
    const parent = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Parent story", type: "story", estimate: 8 });
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Unestimated sub", type: "subtask", parentId: parent.id });

    expect((await getByKey(s.ownerCtx, s.workspace.id, parent.key)).points).toBe(8);
  });
});
