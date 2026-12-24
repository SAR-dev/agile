import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createBaseline, deleteBaseline, diffBaseline, listBaselines } from "@/lib/tickets/baselines";
import { create } from "@/lib/tickets/create";
import { archive, update } from "@/lib/tickets/update";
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
  return { owner, member, workspace, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member"), ctxFor };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("baselines (D4)", () => {
  it("snapshots a filtered set and diffs added, removed (gone vs left scope) and changed", async () => {
    const s = await setup();
    const staying = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Alpha", type: "task", status: "todo" });
    const leaving = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Bravo", type: "task", status: "todo" });
    const gonner = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Charlie", type: "task", status: "todo" });
    await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Already done", type: "task", status: "done" });

    const baseline = await createBaseline(s.memberCtx, s.workspace.id, "ENG", "Monday scope", { status: "todo" });
    expect(baseline.itemCount).toBe(3);
    expect(baseline.mine).toBe(true);

    // Mutations after the snapshot.
    await update(s.memberCtx, s.workspace.id, staying.key, { title: "Alpha renamed", priority: "high" });
    await update(s.memberCtx, s.workspace.id, leaving.key, { status: "done" });
    await archive(s.ownerCtx, s.workspace.id, gonner.key);
    const newcomer = await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "Delta", type: "task", status: "todo" });

    const diff = await diffBaseline(s.ownerCtx, s.workspace.id, "ENG", baseline.id);
    expect(diff.baseline.itemCount).toBe(3);
    expect(diff.currentCount).toBe(2);
    expect(diff.added.map((entry) => entry.id)).toEqual([newcomer.id]);

    const removedById = new Map(diff.removed.map((entry) => [entry.id, entry]));
    expect(removedById.get(leaving.id)?.gone).toBe(false);
    expect(removedById.get(gonner.id)?.gone).toBe(true);

    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0]?.id).toBe(staying.id);
    expect(diff.changed[0]?.changes).toEqual(
      expect.arrayContaining([
        { field: "title", from: "Alpha", to: "Alpha renamed" },
        { field: "priority", from: "medium", to: "high" },
      ]),
    );
  });

  it("enforces unique names and creator-or-owner deletion", async () => {
    const s = await setup();
    await create(s.memberCtx, s.workspace.id, { projectKey: "ENG", title: "One", type: "task" });
    const baseline = await createBaseline(s.memberCtx, s.workspace.id, "ENG", "Scope", {});
    await expect(createBaseline(s.ownerCtx, s.workspace.id, "ENG", "Scope", {})).rejects.toBeInstanceOf(ValidationError);

    const third = await createUser();
    await createMembership({ workspaceId: s.workspace.id, userId: third.id, role: "member" });
    const thirdCtx = s.ctxFor(third.id, "member");
    await expect(deleteBaseline(thirdCtx, s.workspace.id, "ENG", baseline.id)).rejects.toBeInstanceOf(ForbiddenError);

    expect((await listBaselines(thirdCtx, s.workspace.id, "ENG")).map((row) => row.name)).toEqual(["Scope"]);
    expect(await deleteBaseline(s.ownerCtx, s.workspace.id, "ENG", baseline.id)).toEqual({ id: baseline.id });
    expect(await listBaselines(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });

  it("rejects outsiders as not found", async () => {
    const s = await setup();
    const baseline = await createBaseline(s.ownerCtx, s.workspace.id, "ENG", "Scope", {});
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listBaselines(outsiderCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
    await expect(diffBaseline(outsiderCtx, s.workspace.id, "ENG", baseline.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteBaseline(outsiderCtx, s.workspace.id, "ENG", baseline.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
