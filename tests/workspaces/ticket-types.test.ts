import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { archiveType, createType, listTypes, reorderTypes, restoreType, updateType } from "@/lib/workspaces/ticket-types";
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
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { workspace, project, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member") };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("workspace ticket types", () => {
  it("seeds the five defaults on first list with their parent rules", async () => {
    const s = await setup();
    const rows = await listTypes(s.ownerCtx, s.workspace.id);
    expect(rows.map((r) => r.key)).toEqual(["epic", "story", "task", "bug", "subtask"]);
    expect(rows.map((r) => r.parentRule)).toEqual(["none", "epic_child", "epic_child", "epic_child", "subtask"]);
    expect(await listTypes(s.memberCtx, s.workspace.id)).toHaveLength(5);
  });

  it("creates types with slugified unique keys", async () => {
    const s = await setup();
    const first = await createType(s.ownerCtx, s.workspace.id, { name: "Spike", parentRule: "epic_child" });
    expect(first.key).toBe("spike");
    const second = await createType(s.ownerCtx, s.workspace.id, { name: "Spike", parentRule: "any", color: "bug" });
    expect(second.key).toBe("spike-2");
    expect(second.color).toBe("bug");
  });

  it("blocks archiving a type that tickets still use, and allows archive/restore when unused", async () => {
    const s = await setup();
    const rows = await listTypes(s.ownerCtx, s.workspace.id);
    const task = rows.find((r) => r.key === "task") as (typeof rows)[number];
    await createTicket({ projectId: s.project.id, reporterId: s.ownerCtx.userId });

    await expect(archiveType(s.ownerCtx, s.workspace.id, task.id)).rejects.toBeInstanceOf(ValidationError);

    const custom = await createType(s.ownerCtx, s.workspace.id, { name: "Chore", parentRule: "epic_child" });
    const archived = await archiveType(s.ownerCtx, s.workspace.id, custom.id);
    expect(archived.archived).toBe(true);
    expect((await listTypes(s.ownerCtx, s.workspace.id)).some((r) => r.id === custom.id)).toBe(false);
    const restored = await restoreType(s.ownerCtx, s.workspace.id, custom.id);
    expect(restored.archived).toBe(false);
  });

  it("updates name/color/parentRule but never the key", async () => {
    const s = await setup();
    const rows = await listTypes(s.ownerCtx, s.workspace.id);
    const bug = rows.find((r) => r.key === "bug") as (typeof rows)[number];
    const updated = await updateType(s.ownerCtx, s.workspace.id, bug.id, { name: "Defect", color: "epic", parentRule: "any" });
    expect(updated).toMatchObject({ key: "bug", name: "Defect", color: "epic", parentRule: "any" });
  });

  it("rejects parentRule changes that invalidate existing children (downward check)", async () => {
    const s = await setup();
    const rows = await listTypes(s.ownerCtx, s.workspace.id);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const epic = byKey.get("epic") as (typeof rows)[number];
    const task = byKey.get("task") as (typeof rows)[number];

    // A subtask under an epic_child-typed parent, and an epic_child under a root parent.
    const taskParent = await createTicket({ projectId: s.project.id, reporterId: s.ownerCtx.userId, type: "task" });
    await createTicket({ projectId: s.project.id, reporterId: s.ownerCtx.userId, type: "subtask", parentId: taskParent.id });
    const epicParent = await createTicket({ projectId: s.project.id, reporterId: s.ownerCtx.userId, type: "epic" });
    await createTicket({ projectId: s.project.id, reporterId: s.ownerCtx.userId, type: "task", parentId: epicParent.id });

    await expect(updateType(s.ownerCtx, s.workspace.id, task.id, { parentRule: "none" })).rejects.toBeInstanceOf(ValidationError);
    await expect(updateType(s.ownerCtx, s.workspace.id, epic.id, { parentRule: "any" })).rejects.toBeInstanceOf(ValidationError);
    expect((await listTypes(s.ownerCtx, s.workspace.id)).find((row) => row.id === task.id)?.parentRule).toBe("epic_child");
    expect((await listTypes(s.ownerCtx, s.workspace.id)).find((row) => row.id === epic.id)?.parentRule).toBe("none");
  });

  it("reorders active types and rejects partial orders", async () => {
    const s = await setup();
    const rows = await listTypes(s.ownerCtx, s.workspace.id);
    const reversed = [...rows].reverse();
    await reorderTypes(
      s.ownerCtx,
      s.workspace.id,
      reversed.map((r) => r.id),
    );
    expect((await listTypes(s.ownerCtx, s.workspace.id)).map((r) => r.key)).toEqual(["subtask", "bug", "task", "story", "epic"]);
    await expect(reorderTypes(s.ownerCtx, s.workspace.id, [rows[0]?.id ?? ""])).rejects.toBeInstanceOf(ValidationError);
  });

  it("restricts management to owners and hides other workspaces' types", async () => {
    const s = await setup();
    await expect(createType(s.memberCtx, s.workspace.id, { name: "Nope", parentRule: "any" })).rejects.toBeInstanceOf(ForbiddenError);
    const rows = await listTypes(s.ownerCtx, s.workspace.id);
    const task = rows.find((r) => r.key === "task") as (typeof rows)[number];
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listTypes(outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateType(s.ownerCtx, s.workspace.id, task.id, { name: "Work" })).resolves.toMatchObject({ name: "Work" });
    const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
    await expect(updateType(s.ownerCtx, otherWorkspace.id, task.id, { name: "Y" })).rejects.toBeInstanceOf(NotFoundError);
  });
});
