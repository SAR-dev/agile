import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ticketEvents, tickets } from "@/db/schema/tickets";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { projectStatusIds } from "@/lib/workspaces/project-statuses";
import { listStatuses } from "@/lib/workspaces/statuses";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import {
  assignWorkflow,
  createWorkflow,
  listWorkflows,
  previewAssignment,
  previewWorkflowUpdate,
  updateWorkflow,
} from "@/lib/workspaces/workflows";
import { resetTestDb, testDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  await ensureDefaultTypes(workspace.id);
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const rows = await listStatuses(ctx, workspace.id);
  const id = (key: string) => rows.find((row) => row.key === key)?.id ?? "";
  const ids = { todo: id("todo"), doing: id("in_progress"), done: id("done") };
  const newTicket = () => create(ctx, workspace.id, { projectKey: project.key, title: "Work" });
  const statusOf = async (title: string) =>
    (await testDb.select({ statusId: tickets.statusId }).from(tickets).where(eq(tickets.title, title)))[0]?.statusId;
  const flow = (name: string, statusIds: string[]) => ({ name, statusIds, transitions: statusIds.map((toStatusId) => ({ toStatusId })) });
  return { ctx, workspace, project, ids, newTicket, statusOf, flow };
}

describe("moving tickets out of statuses a workflow lacks", () => {
  it("reports them, refuses without a mapping, then moves them and records it", async () => {
    const s = await setup();
    await s.newTicket();
    const narrow = await createWorkflow(s.ctx, s.workspace.id, s.flow("Narrow", [s.ids.doing, s.ids.done]));
    const choice = { projectId: s.project.id, typeId: null, workflowId: narrow.id };

    const impact = await previewAssignment(s.ctx, s.workspace.id, choice);
    expect(impact.stranded).toEqual([{ statusId: s.ids.todo, count: 1 }]);
    expect(impact.targetStatusIds).toEqual([s.ids.doing, s.ids.done]);
    await expect(assignWorkflow(s.ctx, s.workspace.id, choice)).rejects.toBeInstanceOf(ValidationError);
    await expect(assignWorkflow(s.ctx, s.workspace.id, choice, { [s.ids.todo]: s.ids.todo })).rejects.toBeInstanceOf(ValidationError);
    expect(await s.statusOf("Work")).toBe(s.ids.todo);

    await assignWorkflow(s.ctx, s.workspace.id, choice, { [s.ids.todo]: s.ids.done });
    const [moved] = await testDb.select().from(tickets).where(eq(tickets.title, "Work"));
    expect(moved?.statusId).toBe(s.ids.done);
    expect(moved?.resolvedAt).not.toBeNull();
    const events = await testDb
      .select()
      .from(ticketEvents)
      .where(and(eq(ticketEvents.ticketId, moved?.id ?? ""), eq(ticketEvents.type, "status_changed")));
    expect(events).toHaveLength(1);
  });

  it("does the same when a workflow in use drops a status", async () => {
    const s = await setup();
    await s.newTicket();
    const all = [s.ids.todo, s.ids.doing, s.ids.done];
    const flow = await createWorkflow(s.ctx, s.workspace.id, s.flow("Flow", all));
    await assignWorkflow(s.ctx, s.workspace.id, { projectId: s.project.id, typeId: null, workflowId: flow.id });
    const next = s.flow("Flow", [s.ids.doing, s.ids.done]);

    expect((await previewWorkflowUpdate(s.ctx, s.workspace.id, flow.id, next)).stranded).toHaveLength(1);
    await expect(updateWorkflow(s.ctx, s.workspace.id, flow.id, next)).rejects.toBeInstanceOf(ValidationError);
    await updateWorkflow(s.ctx, s.workspace.id, flow.id, next, { [s.ids.todo]: s.ids.doing });
    expect(await s.statusOf("Work")).toBe(s.ids.doing);
  });

  it("keeps every status in the default workflow", async () => {
    const s = await setup();
    const [fallback] = await listWorkflows(s.ctx, s.workspace.id);
    await expect(updateWorkflow(s.ctx, s.workspace.id, fallback?.id ?? "", s.flow("Default", [s.ids.done]))).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});

describe("a project's statuses", () => {
  it("follow its workflow, and new tickets start inside it", async () => {
    const s = await setup();
    expect(await projectStatusIds(s.workspace.id, s.project.id)).toEqual([s.ids.todo, s.ids.doing, s.ids.done]);
    const narrow = await createWorkflow(s.ctx, s.workspace.id, s.flow("Narrow", [s.ids.done, s.ids.doing]));
    await assignWorkflow(s.ctx, s.workspace.id, { projectId: s.project.id, typeId: null, workflowId: narrow.id });
    expect(await projectStatusIds(s.workspace.id, s.project.id)).toEqual([s.ids.done, s.ids.doing]);
    await s.newTicket();
    expect(await s.statusOf("Work")).toBe(s.ids.done);
  });
});
