import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { savedFilters } from "@/db/schema/issues";
import { NotFoundError } from "@/lib/errors";
import { listSavedFilters, saveSavedFilter } from "@/lib/issues/saved-filters";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const outsider = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "SEC" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    systemRole: "user",
  });
  return {
    workspace,
    project,
    otherProject,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("saved filters", () => {
  it("saves and lists the caller's own filters for a project", async () => {
    const s = await setup();
    const saved = await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Bugs triage",
      query: { chips: ["bug", "open"], query: "crash" },
    });
    expect(saved).toMatchObject({ label: "Bugs triage", chips: ["bug", "open"], query: "crash" });

    expect(await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id)).toEqual([saved]);
    // Another member of the same workspace does not see it (private in v1).
    expect(await listSavedFilters(s.ownerCtx, s.workspace.id, s.project.id)).toEqual([]);
  });

  it("overwrites by name instead of duplicating", async () => {
    const s = await setup();
    await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Mine",
      query: { chips: ["mine"], query: "" },
    });
    const again = await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Mine",
      query: { chips: ["blocked"], query: "x" },
    });
    expect(again.chips).toEqual(["blocked"]);
    const rows = await db.select().from(savedFilters);
    expect(rows).toHaveLength(1);
  });

  it("rejects a project from another workspace as not found and writes nothing", async () => {
    const s = await setup();
    await expect(
      saveSavedFilter(s.memberCtx, {
        workspaceId: s.workspace.id,
        projectId: s.otherProject.id,
        name: "Foreign",
        query: { chips: [], query: "" },
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(listSavedFilters(s.memberCtx, s.workspace.id, s.otherProject.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(savedFilters)).toHaveLength(0);
  });

  it("rejects callers without workspace membership as not found", async () => {
    const s = await setup();
    const outsider = await createUser();
    const outsiderCtx: Ctx = { userId: outsider.id, memberships: new Map(), systemRole: "user" };
    await expect(listSavedFilters(outsiderCtx, s.workspace.id, s.project.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      saveSavedFilter(outsiderCtx, {
        workspaceId: s.workspace.id,
        projectId: s.project.id,
        name: "Nope",
        query: { chips: [], query: "" },
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(savedFilters)).toHaveLength(0);
  });
});
