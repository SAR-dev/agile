import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "@/lib/permissions/can";
import { createBaseline, diffBaseline } from "@/lib/tickets/baselines";
import { activeChipsFromParams } from "@/lib/tickets/filter-model";
import { buildPageFilters } from "@/lib/tickets/page-filters";
import { countTickets, listTicketsPage } from "@/lib/tickets/read-model";
import { listSavedFilters, saveSavedFilter } from "@/lib/tickets/saved-filters";
import { resetTestDb } from "../factories/test-db";
import { attachLabel, createLabel, createTicket } from "../factories/tickets";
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
  const ticket = (title: string, extra: Partial<Parameters<typeof createTicket>[0]> = {}) =>
    createTicket({ projectId: project.id, reporterId: owner.id, title, ...extra });
  return { owner, member, workspace, project, ticket, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member") };
}

/** Titles from the list, after checking the count agrees. */
async function titles(s: Awaited<ReturnType<typeof setup>>, params: Record<string, string>) {
  const { filters } = await buildPageFilters(s.ownerCtx, s.workspace.id, "ENG", params);
  const page = await listTicketsPage(s.ownerCtx, s.workspace.id, "ENG", filters);
  expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", filters)).toBe(page.items.length);
  return page.items.map((row) => row.title).sort();
}

beforeEach(async () => {
  await resetTestDb();
});

describe("buildPageFilters", () => {
  it("ignores malformed values", async () => {
    const s = await setup();
    const { filters } = await buildPageFilters(s.ownerCtx, s.workspace.id, "ENG", {
      assignee: "nobody",
      sprint: "x",
      label: "y",
      parent: "z",
      dueFrom: "2027-02-31",
      priorities: "urgent",
    });
    expect([filters.assigneeId, filters.sprintId, filters.labelIds, filters.parentId, filters.dueFrom, filters.priorities]).toEqual(
      Array(6).fill(undefined),
    );
    expect(filters.unassigned).toBe(false);
  });

  it("searches q as plain text, filter syntax included", async () => {
    const s = await setup();
    const login = await s.ticket("Login page", { priority: "high" });
    await s.ticket("Explain priority:high");

    expect(await titles(s, { q: "login" })).toEqual(["Login page"]);
    expect(await titles(s, { q: `ENG-${login.number}` })).toEqual(["Login page"]);
    expect(await titles(s, { q: "priority:high" })).toEqual(["Explain priority:high"]);
  });

  it("filters unassigned tickets and several priorities", async () => {
    const s = await setup();
    await s.ticket("Free low", { priority: "low" });
    await s.ticket("Free high", { priority: "high" });
    await s.ticket("Taken low", { priority: "low", assigneeId: s.member.id });

    expect(await titles(s, { assignee: "unassigned" })).toEqual(["Free high", "Free low"]);
    expect(await titles(s, { priorities: "low" })).toEqual(["Free low", "Taken low"]);
    expect(await titles(s, { assignee: "unassigned", priorities: "low,highest" })).toEqual(["Free low"]);
  });

  it("keeps unassigned and priority through saving and reopening a view", async () => {
    const s = await setup();
    const params = { assignee: "unassigned", priorities: "low,medium" };
    await saveSavedFilter(s.ownerCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Free work",
      query: { version: 2, params },
    });
    const [view] = await listSavedFilters(s.ownerCtx, s.workspace.id, s.project.id);
    expect(view?.params).toEqual(params);
    expect(activeChipsFromParams(params)).toEqual(["assignee:unassigned", "priorities:low,medium"]);
  });

  it("keeps assignee=me pinned to the baseline's creator", async () => {
    const s = await setup();
    await s.ticket("Mine", { assigneeId: s.member.id });
    await s.ticket("Theirs", { assigneeId: s.owner.id });
    const { filters } = await buildPageFilters(s.memberCtx, s.workspace.id, "ENG", { assignee: "me" });
    const baseline = await createBaseline(s.memberCtx, s.workspace.id, "ENG", "Mine", filters);
    const diff = await diffBaseline(s.ownerCtx, s.workspace.id, "ENG", baseline.id);
    expect([baseline.itemCount, diff.currentCount, diff.added.length, diff.removed.length]).toEqual([1, 1, 0, 0]);
  });
});
