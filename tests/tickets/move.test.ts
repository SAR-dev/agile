import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ticketEvents } from "@/db/schema/tickets";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createField, readCustomValues } from "@/lib/projects/fields";
import { create } from "@/lib/tickets/create";
import { moveTicket } from "@/lib/tickets/move";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { createLabel, createSprint, createTicket } from "../factories/tickets";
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
  const eng = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ops = await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, workspace, eng, ops, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member"), ctxFor };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("move ticket between projects (A12b)", () => {
  it("reallocates the number, remaps labels/fields by name/key and clears sprint", async () => {
    const s = await setup();
    const severityEng = await createField(s.ownerCtx, s.workspace.id, "ENG", {
      label: "Severity",
      kind: "select",
      options: ["High", "Low"],
    });
    const severityOps = await createField(s.ownerCtx, s.workspace.id, "OPS", {
      label: "Severity",
      kind: "select",
      options: ["High", "Low"],
    });
    const urgentEng = await createLabel({ projectId: s.eng.id, name: "urgent" });
    const urgentOps = await createLabel({ projectId: s.ops.id, name: "urgent" });
    const onlyEng = await createLabel({ projectId: s.eng.id, name: "eng-only" });
    await createTicket({ projectId: s.ops.id, reporterId: s.owner.id, title: "Already in OPS", number: 1 });
    const sprint = await createSprint({ projectId: s.eng.id });

    const created = await create(s.memberCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Movable",
      type: "task",
      labelIds: [urgentEng.id, onlyEng.id],
      customFields: { [severityEng.id]: "High" },
    });
    await update(s.ownerCtx, s.workspace.id, created.key, { sprintId: sprint.id });

    const result = await moveTicket(s.memberCtx, s.workspace.id, created.key, "OPS");
    expect(result.newKey).toBe("OPS-2");
    expect(result.movedCount).toBe(1);
    expect(result.droppedLabels).toBe(1);
    expect(result.droppedCustomFields).toBe(0);
    expect(result.ticket.projectKey).toBe("OPS");
    expect(result.ticket.labels.map((label) => label.id)).toEqual([urgentOps.id]);
    expect(result.ticket.sprintId).toBeNull();
    expect((await readCustomValues([result.ticket.id])).get(result.ticket.id)).toEqual({ [severityOps.id]: "High" });

    await expect(getByKey(s.ownerCtx, s.workspace.id, created.key)).rejects.toBeInstanceOf(NotFoundError);
    const events = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, result.ticket.id));
    expect(events.some((event) => event.type === "field_changed" && event.payload.field === "project")).toBe(true);
  });

  it("moves the subtask subtree together, preserving hierarchy and sequential numbers", async () => {
    const s = await setup();
    const epic = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Epic", type: "epic" });
    const task = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Task", type: "task", parentId: epic.id });
    const subtask = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Sub", type: "subtask", parentId: task.id });

    const result = await moveTicket(s.ownerCtx, s.workspace.id, epic.key, "OPS");
    expect(result.movedCount).toBe(3);
    expect(result.newKey).toBe("OPS-1");
    const moved = await listTickets(s.ownerCtx, s.workspace.id, "OPS", { limit: 200 });
    expect(moved.map((row) => row.number).sort((a, b) => a - b)).toEqual([1, 2, 3]);
    const byTitle = new Map(moved.map((row) => [row.title, row]));
    expect(byTitle.get("Task")?.parentId).toBe(epic.id);
    expect(byTitle.get("Sub")?.parentId).toBe(task.id);
    expect(byTitle.get("Epic")?.parentId).toBeNull();
    void subtask;
  });

  it("drops custom values whose field does not exist in the target", async () => {
    const s = await setup();
    const note = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Eng note", kind: "text" });
    const created = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Has eng-only field",
      type: "task",
      customFields: { [note.id]: "secret" },
    });
    const result = await moveTicket(s.ownerCtx, s.workspace.id, created.key, "OPS");
    expect(result.droppedCustomFields).toBe(1);
    expect((await readCustomValues([result.ticket.id])).get(result.ticket.id) ?? {}).toEqual({});
  });

  it("refuses subtask-only moves, same-project moves and outsiders", async () => {
    const s = await setup();
    const task = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Task", type: "task" });
    const subtask = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Sub", type: "subtask", parentId: task.id });
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(moveTicket(s.ownerCtx, s.workspace.id, subtask.key, "OPS")).rejects.toBeInstanceOf(ValidationError);
    await expect(moveTicket(s.ownerCtx, s.workspace.id, task.key, "ENG")).rejects.toBeInstanceOf(ValidationError);
    await expect(moveTicket(outsiderCtx, s.workspace.id, task.key, "OPS")).rejects.toBeInstanceOf(NotFoundError);
    await expect(moveTicket(s.ownerCtx, s.workspace.id, task.key, "NOPE")).rejects.toBeInstanceOf(NotFoundError);
    // Nothing moved.
    expect((await getByKey(s.ownerCtx, s.workspace.id, task.key)).projectKey).toBe("ENG");
  });
});
