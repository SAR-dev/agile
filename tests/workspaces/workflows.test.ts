import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { comments } from "@/db/schema/comments";
import { ticketTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { runCustomAction } from "@/lib/automations/custom-actions";
import { createRule } from "@/lib/automations/service";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { bulkUpdateTickets } from "@/lib/tickets/bulk";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { setStatus, update } from "@/lib/tickets/update";
import { createStatus, ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { listTransitionRules } from "@/lib/workspaces/transition-list";
import { canMove } from "@/lib/workspaces/transition-rules";
import { setTransitions } from "@/lib/workspaces/transitions";
import type { TransitionConditions } from "@/lib/workspaces/workflow-conditions";
import { assignWorkflow, createWorkflow, deleteWorkflow, listWorkflows, updateWorkflow } from "@/lib/workspaces/workflows";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

beforeEach(resetTestDb);

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  await ensureDefaultTypes(workspace.id);
  await ensureDefaultStatuses(workspace.id);
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const statusId = async (key: string) => {
    const [row] = await db
      .select()
      .from(ST)
      .where(and(eq(ST.workspaceId, workspace.id), eq(ST.key, key)));
    if (!row) throw new Error(`missing ${key}`);
    return row.id;
  };
  const typeId = async (key: string) => {
    const [row] = await db
      .select()
      .from(IT)
      .where(and(eq(IT.workspaceId, workspace.id), eq(IT.key, key)));
    if (!row) throw new Error(`missing ${key}`);
    return row.id;
  };
  const ids = { todo: await statusId("todo"), doing: await statusId("in_progress"), done: await statusId("done") };
  const ownerCtx = ctxFor(owner.id, "owner");
  const memberCtx = ctxFor(member.id, "member");

  /** todo → done under the given conditions, for the whole project. */
  const guard = async (conditions: TransitionConditions, projectId = project.id) => {
    const flow = await createWorkflow(ownerCtx, workspace.id, {
      name: "Guarded",
      statusIds: [ids.todo, ids.done],
      transitions: [{ fromStatusId: ids.todo, toStatusId: ids.done, conditions }],
    });
    await assignWorkflow(ownerCtx, workspace.id, { projectId, typeId: null, workflowId: flow.id });
    return flow;
  };
  const ticket = (ctx = ownerCtx, extra: { type?: string; parentId?: string; projectKey?: string } = {}) =>
    create(ctx, workspace.id, { projectKey: "ENG", title: "Work", ...extra });
  return { owner, member, workspace, project, ownerCtx, memberCtx, ids, statusId, typeId, guard, ticket };
}

const refusal = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ValidationError);
  return (error as ValidationError).fields.status;
};

describe("default workflow", () => {
  it("allows any move, including into statuses added later", async () => {
    const s = await setup();
    const review = await createStatus(s.ownerCtx, s.workspace.id, { name: "In review", category: "doing" });
    const [flow] = await listWorkflows(s.memberCtx, s.workspace.id);
    expect(flow?.isDefault).toBe(true);
    expect(flow?.statusIds).toContain(review.id);
    const { key } = await s.ticket();
    await setStatus(s.memberCtx, s.workspace.id, key, "done");
    await setStatus(s.memberCtx, s.workspace.id, key, review.key);
    expect(await listTransitionRules(s.memberCtx, s.workspace.id, s.project.id)).toEqual([]);
  });
});

describe("assignment", () => {
  it("lets two projects enforce different workflows", async () => {
    const s = await setup();
    const other = await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    await s.guard({});
    const eng = await s.ticket();
    const ops = await s.ticket(s.ownerCtx, { projectKey: "OPS" });
    expect(await refusal(setStatus(s.ownerCtx, s.workspace.id, eng.key, "in_progress"))).toBe("transition_not_allowed");
    await setStatus(s.ownerCtx, s.workspace.id, ops.key, "in_progress");
    expect(await listTransitionRules(s.ownerCtx, s.workspace.id, other.id)).toEqual([]);
    const rules = await listTransitionRules(s.ownerCtx, s.workspace.id, s.project.id);
    expect(canMove(rules, "task", "todo", "done")).toBe(true);
    expect(canMove(rules, "task", "todo", "in_progress")).toBe(false);
    // A status the workflow does not use is left through any transition into the target.
    expect(canMove(rules, "task", "in_progress", "done")).toBe(true);
  });

  it("prefers project and type over project over default", async () => {
    const s = await setup();
    await s.guard({});
    const open = await createWorkflow(s.ownerCtx, s.workspace.id, {
      name: "Bugs",
      statusIds: [s.ids.todo, s.ids.doing],
      transitions: [{ toStatusId: s.ids.doing }],
    });
    await assignWorkflow(s.ownerCtx, s.workspace.id, { projectId: s.project.id, typeId: await s.typeId("bug"), workflowId: open.id });
    const bug = await s.ticket(s.ownerCtx, { type: "bug" });
    const task = await s.ticket();
    await setStatus(s.ownerCtx, s.workspace.id, bug.key, "in_progress");
    expect(await refusal(setStatus(s.ownerCtx, s.workspace.id, task.key, "in_progress"))).toBe("transition_not_allowed");
  });

  it("is owner-only, workspace-scoped, and protects workflows in use", async () => {
    const s = await setup();
    const flow = await s.guard({});
    const input = { name: "X", statusIds: [s.ids.todo], transitions: [] };
    await expect(createWorkflow(s.memberCtx, s.workspace.id, input)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      createWorkflow(s.ownerCtx, s.workspace.id, { ...input, transitions: [{ toStatusId: s.ids.done }] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(createWorkflow(s.ownerCtx, s.workspace.id, { ...input, statusIds: [crypto.randomUUID()] })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      assignWorkflow(s.ownerCtx, s.workspace.id, { projectId: s.project.id, typeId: null, workflowId: crypto.randomUUID() }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateWorkflow(s.ownerCtx, s.workspace.id, crypto.randomUUID(), input)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteWorkflow(s.ownerCtx, s.workspace.id, flow.id)).rejects.toBeInstanceOf(ValidationError);
    await assignWorkflow(s.ownerCtx, s.workspace.id, { projectId: s.project.id, typeId: null, workflowId: null });
    await deleteWorkflow(s.ownerCtx, s.workspace.id, flow.id);
    const [fallback] = await listWorkflows(s.ownerCtx, s.workspace.id);
    await expect(deleteWorkflow(s.ownerCtx, s.workspace.id, fallback?.id ?? "")).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("conditions", () => {
  it("offers and allows a move only to who may make it", async () => {
    const s = await setup();
    await s.guard({ who: ["assignee", "owner"] });
    const { key } = await s.ticket();
    const hidden = await listTransitionRules(s.memberCtx, s.workspace.id, s.project.id);
    expect(canMove(hidden, "task", "todo", "done", { assigneeId: s.owner.id })).toBe(false);
    expect(canMove(hidden, "task", "todo", "done", { assigneeId: s.member.id })).toBe(true);
    expect(canMove(await listTransitionRules(s.ownerCtx, s.workspace.id, s.project.id), "task", "todo", "done")).toBe(true);
    expect(await refusal(setStatus(s.memberCtx, s.workspace.id, key, "done"))).toBe("transition_not_permitted");
    const [bulk] = await bulkUpdateTickets(s.memberCtx, s.workspace.id, "ENG", [key], { status: "done" });
    expect(bulk?.fields?.status).toBe("transition_not_permitted");
    expect(bulk?.message).toContain("the assignee or a workspace owner");
    // Becoming the assignee in the same update does not count: the ticket is judged as it stands.
    expect(await refusal(update(s.memberCtx, s.workspace.id, key, { assigneeId: s.member.id, status: "done" }))).toBe(
      "transition_not_permitted",
    );
    await update(s.ownerCtx, s.workspace.id, key, { assigneeId: s.member.id });
    await setStatus(s.memberCtx, s.workspace.id, key, "done");
  });

  it("waits for required fields and subtasks", async () => {
    const s = await setup();
    await s.guard({ must: { requiredFields: ["assigneeId"], subtasksDone: true } });
    const parent = await s.ticket();
    const child = await s.ticket(s.ownerCtx, { type: "subtask", parentId: parent.id });
    expect(await refusal(setStatus(s.ownerCtx, s.workspace.id, parent.key, "done"))).toBe("transition_requires_fields");
    expect(await refusal(update(s.ownerCtx, s.workspace.id, parent.key, { status: "done", assigneeId: s.owner.id }))).toBe(
      "transition_subtasks_open",
    );
    await update(s.ownerCtx, s.workspace.id, child.key, { status: "done", assigneeId: s.owner.id });
    await update(s.ownerCtx, s.workspace.id, parent.key, { status: "done", assigneeId: s.owner.id });
  });

  it("assigns and comments after the move", async () => {
    const s = await setup();
    await s.guard({
      after: [
        { type: "assign", assigneeId: s.member.id },
        { type: "add_comment", body: "Finished {{ticket.key}}" },
      ],
    });
    const { key } = await s.ticket();
    const moved = await setStatus(s.ownerCtx, s.workspace.id, key, "done");
    expect(moved.assignee?.id).toBe(s.member.id);
    const [comment] = await db.select().from(comments);
    expect(comment?.bodyText).toBe(`Finished ${key}`);
  });

  it("judges an automated move against the rule's actor and records the refusal", async () => {
    const s = await setup();
    await s.guard({ who: ["reporter"] });
    const rule = await createRule(s.ownerCtx, s.workspace.id, {
      name: "Finish",
      trigger: "manual",
      conditions: [],
      actions: [{ type: "set_status", status: "done" }],
    });
    const { key } = await s.ticket(s.memberCtx);
    await expect(runCustomAction(s.memberCtx, s.workspace.id, key, rule.id)).rejects.toBeInstanceOf(ValidationError);
    expect((await getByKey(s.ownerCtx, s.workspace.id, key)).status).toBe("todo");
    const [run] = await db.select().from(automationRuns);
    expect(JSON.stringify(run)).toContain("Only the reporter can move");
  });
});

describe("old per-type rules", () => {
  it("become the type's workflow in every project, including later ones", async () => {
    const s = await setup();
    const bugType = await s.typeId("bug");
    const edges = [{ fromStatusId: s.ids.todo, toStatusId: s.ids.doing, requiredFields: ["assigneeId"] }];
    await setTransitions(s.ownerCtx, s.workspace.id, bugType, edges);
    await createProject({ workspaceId: s.workspace.id, key: "NEW" });
    for (const projectKey of ["ENG", "NEW"]) {
      const bug = await s.ticket(s.ownerCtx, { type: "bug", projectKey });
      expect(await refusal(setStatus(s.ownerCtx, s.workspace.id, bug.key, "done"))).toBe("transition_not_allowed");
      expect(await refusal(setStatus(s.ownerCtx, s.workspace.id, bug.key, "in_progress"))).toBe("transition_requires_fields");
    }
    // A status no rule names stays a dead end, as before.
    const stuck = await s.ticket();
    await setStatus(s.ownerCtx, s.workspace.id, stuck.key, "done");
    await update(s.ownerCtx, s.workspace.id, stuck.key, { type: "bug" });
    expect(await refusal(setStatus(s.ownerCtx, s.workspace.id, stuck.key, "in_progress"))).toBe("transition_not_allowed");

    await setTransitions(s.ownerCtx, s.workspace.id, bugType, []);
    expect(await listWorkflows(s.ownerCtx, s.workspace.id)).toHaveLength(1);
  });
});
