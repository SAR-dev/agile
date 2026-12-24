import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { archiveStatus, createStatus, listStatuses, reorderStatuses, restoreStatus, updateStatus } from "@/lib/workspaces/statuses";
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

describe("workspace statuses", () => {
  it("seeds the three defaults on first list and lists them in rank order", async () => {
    const s = await setup();
    const rows = await listStatuses(s.ownerCtx, s.workspace.id);
    expect(rows.map((r) => r.key)).toEqual(["todo", "in_progress", "done"]);
    expect(rows.map((r) => r.category)).toEqual(["todo", "doing", "done"]);
    // Second list does not duplicate the seeds.
    expect(await listStatuses(s.memberCtx, s.workspace.id)).toHaveLength(3);
  });

  it("creates statuses with slugified unique keys", async () => {
    const s = await setup();
    const first = await createStatus(s.ownerCtx, s.workspace.id, { name: "In Review", category: "doing" });
    expect(first.key).toBe("in-review");
    const second = await createStatus(s.ownerCtx, s.workspace.id, { name: "In Review", category: "doing" });
    expect(second.key).toBe("in-review-2");
  });

  it("blocks archiving a status that tickets still use, and the last status of a category", async () => {
    const s = await setup();
    const rows = await listStatuses(s.ownerCtx, s.workspace.id);
    const todo = rows.find((r) => r.key === "todo") as (typeof rows)[number];
    const doing = rows.find((r) => r.key === "in_progress") as (typeof rows)[number];
    await createTicket({ projectId: s.project.id, reporterId: s.ownerCtx.userId });

    await expect(archiveStatus(s.ownerCtx, s.workspace.id, todo.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(archiveStatus(s.ownerCtx, s.workspace.id, doing.id)).rejects.toBeInstanceOf(ValidationError);

    const custom = await createStatus(s.ownerCtx, s.workspace.id, { name: "Triage", category: "todo" });
    const archived = await archiveStatus(s.ownerCtx, s.workspace.id, custom.id);
    expect(archived.archived).toBe(true);
    const restored = await restoreStatus(s.ownerCtx, s.workspace.id, custom.id);
    expect(restored.archived).toBe(false);
  });

  it("guards the last-in-category rule on category changes", async () => {
    const s = await setup();
    const rows = await listStatuses(s.ownerCtx, s.workspace.id);
    const doing = rows.find((r) => r.key === "in_progress") as (typeof rows)[number];
    await expect(updateStatus(s.ownerCtx, s.workspace.id, doing.id, { category: "todo" })).rejects.toBeInstanceOf(ValidationError);
    const renamed = await updateStatus(s.ownerCtx, s.workspace.id, doing.id, { name: "Working on it" });
    expect(renamed.name).toBe("Working on it");
    expect(renamed.key).toBe("in_progress");
  });

  it("reorders active statuses and rejects partial orders", async () => {
    const s = await setup();
    const rows = await listStatuses(s.ownerCtx, s.workspace.id);
    const reversed = [...rows].reverse();
    await reorderStatuses(
      s.ownerCtx,
      s.workspace.id,
      reversed.map((r) => r.id),
    );
    expect((await listStatuses(s.ownerCtx, s.workspace.id)).map((r) => r.key)).toEqual(["done", "in_progress", "todo"]);
    await expect(reorderStatuses(s.ownerCtx, s.workspace.id, [rows[0]?.id ?? ""])).rejects.toBeInstanceOf(ValidationError);
  });

  it("restricts management to owners and hides other workspaces' statuses", async () => {
    const s = await setup();
    await expect(createStatus(s.memberCtx, s.workspace.id, { name: "Nope", category: "todo" })).rejects.toBeInstanceOf(ForbiddenError);
    const rows = await listStatuses(s.ownerCtx, s.workspace.id);
    const todo = rows[0] as (typeof rows)[number];
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listStatuses(outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateStatus(s.ownerCtx, s.workspace.id, todo.id, { name: "X" })).resolves.toMatchObject({ name: "X" });
    const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
    await expect(updateStatus(s.ownerCtx, otherWorkspace.id, todo.id, { name: "Y" })).rejects.toBeInstanceOf(NotFoundError);
  });
});
