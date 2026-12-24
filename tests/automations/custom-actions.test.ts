import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { ticketTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { listCustomActions, runCustomAction } from "@/lib/automations/custom-actions";
import { createRule, updateRule } from "@/lib/automations/service";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { setTransitions } from "@/lib/workspaces/transitions";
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
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const triageRule = await createRule(ctxFor(owner.id, "owner"), workspace.id, {
    name: "Triage bug",
    trigger: "manual",
    conditions: [{ field: "type", op: "eq", value: "bug" }],
    actions: [
      { type: "set_field", field: "priority", value: "highest" },
      { type: "add_comment", body: "Triaged — marked highest priority." },
    ],
  });
  return { owner, member, workspace, triageRule, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member"), ctxFor };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("custom actions (D3)", () => {
  it("lists only condition-matching manual actions and runs them as the creator", async () => {
    const s = await setup();
    const bug = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Buggy", type: "bug" });
    const task = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Tasky", type: "task" });

    expect(await listCustomActions(s.memberCtx, s.workspace.id, bug.key)).toEqual([{ id: s.triageRule.id, name: "Triage bug" }]);
    expect(await listCustomActions(s.memberCtx, s.workspace.id, task.key)).toEqual([]);

    const ran = await runCustomAction(s.memberCtx, s.workspace.id, bug.key, s.triageRule.id);
    expect(ran.priority).toBe("highest");
    const all = await db.select().from(comments);
    expect(all.some((comment) => comment.bodyText?.includes("Triaged — marked highest priority."))).toBe(true);
    // The comment is authored by the rule creator, not the clicking member.
    expect(all.find((comment) => comment.bodyText?.includes("Triaged"))?.authorId).toBe(s.owner.id);
  });

  it("rejects unavailable, disabled and foreign actions without changes", async () => {
    const s = await setup();
    const bug = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Buggy", type: "bug" });
    const task = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Tasky", type: "task" });

    await expect(runCustomAction(s.memberCtx, s.workspace.id, task.key, s.triageRule.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(runCustomAction(s.memberCtx, s.workspace.id, bug.key, crypto.randomUUID())).rejects.toBeInstanceOf(ValidationError);

    await updateRule(s.ownerCtx, s.workspace.id, s.triageRule.id, { enabled: false });
    await expect(runCustomAction(s.memberCtx, s.workspace.id, bug.key, s.triageRule.id)).rejects.toBeInstanceOf(ValidationError);
    expect(await listCustomActions(s.memberCtx, s.workspace.id, bug.key)).toEqual([]);

    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(runCustomAction(outsiderCtx, s.workspace.id, bug.key, s.triageRule.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listCustomActions(outsiderCtx, s.workspace.id, bug.key)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("fails loudly when the action set is blocked (e.g. by a status transition rule)", async () => {
    const s = await setup();
    await ensureDefaultStatuses(s.workspace.id);
    const idOf = async (table: typeof ST | typeof IT, key: string) => {
      const column = table === ST ? ST.key : IT.key;
      const [row] = await db
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.workspaceId, s.workspace.id), eq(column, key)))
        .limit(1);
      if (!row) throw new Error(`missing ${key}`);
      return row.id;
    };
    const finish = await createRule(s.ownerCtx, s.workspace.id, {
      name: "Finish now",
      trigger: "manual",
      conditions: [],
      actions: [{ type: "set_status", status: "done" }],
    });
    const bug = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Blocked", type: "bug" });
    await setTransitions(s.ownerCtx, s.workspace.id, await idOf(IT, "bug"), [
      { fromStatusId: await idOf(ST, "todo"), toStatusId: await idOf(ST, "in_progress") },
    ]);

    await expect(runCustomAction(s.memberCtx, s.workspace.id, bug.key, finish.id)).rejects.toBeInstanceOf(ValidationError);
    expect((await getByKey(s.ownerCtx, s.workspace.id, bug.key)).status).not.toBe("done");
  });
});
