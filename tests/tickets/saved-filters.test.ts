import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { savedFilters } from "@/db/schema/tickets";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { deleteSavedFilter, listSavedFilters, saveSavedFilter } from "@/lib/tickets/saved-filters";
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
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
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
    expect(saved).toMatchObject({
      label: "Bugs triage",
      chips: ["open", "bug"],
      query: "crash",
      params: { open: "1", type: "bug", q: "crash" },
      projectId: s.project.id,
    });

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
    expect(again.params).toEqual({ blocked: "1", q: "x" });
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
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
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

  it("round-trips the full v2 param record incl. sort, group, columns and custom fields (A10)", async () => {
    const s = await setup();
    const params = {
      q: "login",
      open: "1",
      assignee: "me",
      priorities: "high,highest",
      sort: "due",
      group: "Status",
      cols: "Sprint,Release",
      cf_severity: "high",
      dueBefore: "2026-12-31",
    };
    const saved = await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Full view",
      query: { version: 2, params },
    });
    expect(saved.params).toEqual(params);
    expect((await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id))[0]?.params).toEqual(params);
  });

  it("keeps workspace-scope saved searches separate from project views", async () => {
    const s = await setup();
    await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Shared name",
      query: { version: 2, params: { open: "1" } },
    });
    const wsView = await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: null,
      name: "Shared name",
      query: { version: 2, params: { q: "login", sort: "updated" } },
    });
    expect(wsView.projectId).toBeNull();

    expect((await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id)).map((view) => view.params)).toEqual([{ open: "1" }]);
    expect((await listSavedFilters(s.memberCtx, s.workspace.id, null)).map((view) => view.params)).toEqual([
      { q: "login", sort: "updated" },
    ]);

    // Overwriting the workspace view does not touch the project view.
    await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: null,
      name: "Shared name",
      query: { version: 2, params: { q: "logout" } },
    });
    expect((await listSavedFilters(s.memberCtx, s.workspace.id, null))[0]?.params).toEqual({ q: "logout" });
    expect((await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id))[0]?.params).toEqual({ open: "1" });
    expect(await db.select().from(savedFilters)).toHaveLength(2);
  });

  it("converts legacy rows (tickets chips and board chips) to params on read", async () => {
    const s = await setup();
    await db.insert(savedFilters).values([
      {
        workspaceId: s.workspace.id,
        projectId: s.project.id,
        userId: s.member.id,
        name: "Legacy tickets",
        query: { chips: ["mine", "open"], query: "crash" },
      },
      {
        workspaceId: s.workspace.id,
        projectId: s.project.id,
        userId: s.member.id,
        name: "Legacy board",
        query: { chips: ["scope:backlog", "group:epic", "blocked"], query: "login" },
      },
    ]);
    const views = await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id);
    expect(views.find((view) => view.label === "Legacy tickets")?.params).toEqual({ open: "1", assignee: "me", q: "crash" });
    expect(views.find((view) => view.label === "Legacy board")?.params).toEqual({
      scope: "backlog",
      group: "epic",
      blocked: "1",
      q: "login",
    });
  });

  it("only the creator can delete a view", async () => {
    const s = await setup();
    const saved = await saveSavedFilter(s.memberCtx, {
      workspaceId: s.workspace.id,
      projectId: null,
      name: "Mine to delete",
      query: { version: 2, params: { q: "x" } },
    });
    await expect(deleteSavedFilter(s.ownerCtx, s.workspace.id, saved.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await deleteSavedFilter(s.memberCtx, s.workspace.id, saved.id)).toEqual({ id: saved.id });
    expect(await listSavedFilters(s.memberCtx, s.workspace.id, null)).toEqual([]);
  });
});
