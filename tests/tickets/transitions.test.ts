import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ticketTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { listTransitions, setTransitions } from "@/lib/workspaces/transitions";
import { resetTestDb } from "../factories/test-db";
import { createLabel } from "../factories/tickets";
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
  const idBy = async (table: typeof ST | typeof IT, key: string) => {
    const column = table === ST ? ST.key : IT.key;
    const [row] = await db
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.workspaceId, workspace.id), eq(column, key)))
      .limit(1);
    if (!row) throw new Error(`missing ${key}`);
    return row.id;
  };
  return {
    owner,
    member,
    workspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    ctxFor,
    statusId: (key: string) => idBy(ST, key),
    typeId: (key: string) => idBy(IT, key),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("status transition rules (D2)", () => {
  it("leaves types unrestricted until rules exist, then enforces the edge set", async () => {
    const s = await setup();
    const bug = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Bug one", type: "bug" });
    // No rules: todo -> done directly is fine.
    const raced = await update(s.memberCtx, s.workspace.id, bug.key, { status: "done" });
    expect(raced.status).toBe("done");

    const bug2 = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Bug two", type: "bug" });
    await setTransitions(s.ownerCtx, s.workspace.id, await s.typeId("bug"), [
      { fromStatusId: await s.statusId("todo"), toStatusId: await s.statusId("in_progress") },
      { fromStatusId: await s.statusId("in_progress"), toStatusId: await s.statusId("done") },
    ]);
    await expect(update(s.memberCtx, s.workspace.id, bug2.key, { status: "done" })).rejects.toBeInstanceOf(ValidationError);
    expect((await getByKey(s.ownerCtx, s.workspace.id, bug2.key)).status).not.toBe("done");
    expect((await update(s.memberCtx, s.workspace.id, bug2.key, { status: "in_progress" })).status).toBe("in_progress");

    // Other types stay unrestricted.
    const task = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Task one", type: "task" });
    expect((await update(s.memberCtx, s.workspace.id, task.key, { status: "done" })).status).toBe("done");
  });

  it("requires fields named by the edge, satisfiable in the same update", async () => {
    const s = await setup();
    const label = await createLabel({ projectId: s.project.id, name: "triaged" });
    await setTransitions(s.ownerCtx, s.workspace.id, await s.typeId("bug"), [
      {
        fromStatusId: await s.statusId("todo"),
        toStatusId: await s.statusId("in_progress"),
        requiredFields: ["assigneeId", "dueDate", "labels"],
      },
    ]);
    const bug = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Needs fields", type: "bug" });

    const failure = await update(s.memberCtx, s.workspace.id, bug.key, { status: "in_progress" }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ValidationError);
    if (failure instanceof ValidationError) {
      expect(failure.fields).toMatchObject({ assigneeId: "required", dueDate: "required", labels: "required" });
    }

    const ok = await update(s.memberCtx, s.workspace.id, bug.key, {
      status: "in_progress",
      assigneeId: s.member.id,
      dueDate: "2026-12-20",
      labelIds: [label.id],
    });
    expect(ok.status).toBe("in_progress");
    expect(ok.assignee?.id).toBe(s.member.id);
  });

  it("validates edges, scopes by workspace, and clearing rules restores freedom", async () => {
    const s = await setup();
    const bugType = await s.typeId("bug");
    const todo = await s.statusId("todo");

    await expect(setTransitions(s.ownerCtx, s.workspace.id, bugType, [{ fromStatusId: todo, toStatusId: todo }])).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      setTransitions(s.ownerCtx, s.workspace.id, bugType, [
        { fromStatusId: todo, toStatusId: await s.statusId("done"), requiredFields: ["bogus"] },
      ]),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      setTransitions(s.ownerCtx, s.workspace.id, bugType, [{ fromStatusId: todo, toStatusId: crypto.randomUUID() }]),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(setTransitions(s.memberCtx, s.workspace.id, bugType, [])).rejects.toBeInstanceOf(ForbiddenError);

    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listTransitions(outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(setTransitions(s.ownerCtx, s.workspace.id, crypto.randomUUID(), [])).rejects.toBeInstanceOf(NotFoundError);

    await setTransitions(s.ownerCtx, s.workspace.id, bugType, [{ fromStatusId: todo, toStatusId: await s.statusId("in_progress") }]);
    expect(await listTransitions(s.ownerCtx, s.workspace.id)).toHaveLength(1);
    await setTransitions(s.ownerCtx, s.workspace.id, bugType, []);
    expect(await listTransitions(s.ownerCtx, s.workspace.id)).toEqual([]);

    const bug = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Free again", type: "bug" });
    expect((await update(s.memberCtx, s.workspace.id, bug.key, { status: "done" })).status).toBe("done");
  });
});
