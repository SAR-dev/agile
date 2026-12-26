import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createField } from "@/lib/projects/fields";
import { setProjectMember } from "@/lib/projects/members";
import { create } from "@/lib/tickets/create";
import { countTickets, listTickets } from "@/lib/tickets/read-model";
import { deleteSavedFilter, listSavedFilters, saveSavedFilter, setSavedFilterShared } from "@/lib/tickets/saved-filters";
import { toggleWatcher } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { attachLabel, createLabel, createSprint, createTicket, createTicketLink } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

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
  return {
    owner,
    member,
    workspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
  };
}

const titles = (rows: { title: string }[]) => rows.map((row) => row.title).sort();

beforeEach(async () => {
  await resetTestDb();
});

describe("listTickets structured filters", () => {
  it("filters by category, openOnly, type and priorities", async () => {
    const s = await setup();
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Todo bug", type: "bug", priority: "highest" });
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Doing task", status: "in_progress", priority: "low" });
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Done task", status: "done" });

    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { category: "doing" }))).toEqual(["Doing task"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { openOnly: true }))).toEqual(["Doing task", "Todo bug"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { type: "bug" }))).toEqual(["Todo bug"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { priorities: ["highest", "high"] }))).toEqual(["Todo bug"]);
  });

  it("matches any of several types and assignees, and both filters together", async () => {
    const s = await setup();
    const add = (title: string, type: string, assigneeId?: string) =>
      createTicket({ projectId: s.project.id, reporterId: s.owner.id, title, type, assigneeId });
    await add("Owner bug", "bug", s.owner.id);
    await add("Member task", "task", s.member.id);
    await add("Member story", "story", s.member.id);
    await add("Loose task", "task");

    const filters = { types: ["bug", "task"], assigneeIds: [s.owner.id, s.member.id] };
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", filters))).toEqual(["Member task", "Owner bug"]);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", filters)).toBe(2);
    expect(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { types: ["nope"] })).toEqual([]);
  });

  it("filters by watching user (F4)", async () => {
    const s = await setup();
    const watched = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Watched one", assigneeId: s.member.id });
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Unwatched one" });
    await toggleWatcher(s.memberCtx, s.workspace.id, `ENG-${watched.number}`);
    const rows = await listTickets(s.ownerCtx, s.workspace.id, "ENG", { watchingUserId: s.member.id });
    expect(titles(rows)).toEqual(["Watched one"]);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { watchingUserId: s.member.id })).toBe(1);
    expect(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { watchingUserId: s.owner.id })).toEqual([]);
  });

  it("filters by sprint state, labels, parent, assignee and due windows", async () => {
    const s = await setup();
    const planned = await createSprint({ projectId: s.project.id, name: "Planned one" });
    const active = await createSprint({ projectId: s.project.id, name: "Active one" });
    await db.update(sprints).set({ state: "active" }).where(eq(sprints.id, active.id));

    const epic = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Epic", type: "epic" });
    const child = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Child",
      type: "story",
      parentId: epic.id,
      sprintId: active.id,
      assigneeId: s.member.id,
      dueDate: "2026-12-20",
    });
    const other = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Other",
      sprintId: planned.id,
      dueDate: "2027-03-01",
    });
    void child;
    const label = await createLabel({ projectId: s.project.id, name: "urgent" });
    await attachLabel(other.id, label.id);

    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { sprintState: "active" }))).toEqual(["Child"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { labelIds: [label.id] }))).toEqual(["Other"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { parentId: epic.id }))).toEqual(["Child"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { assigneeId: s.member.id }))).toEqual(["Child"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { unassigned: true }))).toEqual(["Epic", "Other"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { dueFrom: "2026-01-01", dueTo: "2026-12-31" }))).toEqual(["Child"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { dueBefore: "2027-01-01" }))).toEqual(["Child"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { noDueDate: true }))).toEqual(["Epic"]);
  });

  it("filters blocked-only and custom-field equality", async () => {
    const s = await setup();
    const severity = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Severity", kind: "select", options: ["High", "Low"] });
    const blocker = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Blocker" });
    const blocked = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Blocked one" });
    await createTicketLink({ sourceId: blocker.id, targetId: blocked.id, type: "blocks", createdBy: s.owner.id });
    await create(s.ownerCtx, s.workspace.id, {
      title: "Severe",
      projectKey: "ENG",
      type: "task",
      customFields: { [severity.id]: "High" },
    });
    await create(s.ownerCtx, s.workspace.id, {
      title: "Mild",
      projectKey: "ENG",
      type: "task",
      customFields: { [severity.id]: "Low" },
    });

    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { blockedOnly: true }))).toEqual(["Blocked one"]);
    expect(
      titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { customEquals: [{ fieldId: severity.id, value: "High" }] })),
    ).toEqual(["Severe"]);
  });

  it("searches title, description, key and label names", async () => {
    const s = await setup();
    const label = await createLabel({ projectId: s.project.id, name: "onboarding" });
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Plain title" });
    await attachLabel(ticket.id, label.id);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { search: "onboarding" }))).toEqual(["Plain title"]);
    expect(titles(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { search: "ENG-1" }))).toEqual(["Plain title"]);
  });
});

describe("countTickets honest totals (A2a)", () => {
  it("matches listTickets under the same filters and ignores the limit window", async () => {
    const s = await setup();
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Todo bug", type: "bug", priority: "highest" });
    await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Doing task",
      status: "in_progress",
      priority: "low",
      assigneeId: s.member.id,
    });
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Done task", status: "done" });

    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG")).toBe(3);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { category: "doing" })).toBe(1);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { openOnly: true })).toBe(2);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { priorities: ["highest"] })).toBe(1);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { assigneeId: s.member.id })).toBe(1);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { sprintId: null })).toBe(3);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { search: "bug" })).toBe(1);
    // The count is the full total even when the list window is smaller.
    expect(await listTickets(s.ownerCtx, s.workspace.id, "ENG", { limit: 2 })).toHaveLength(2);
    expect(await countTickets(s.ownerCtx, s.workspace.id, "ENG", { limit: 2 })).toBe(3);
  });

  it("does not leak restricted projects into workspace-wide counts", async () => {
    const s = await setup();
    const secret = await createProject({ workspaceId: s.workspace.id, key: "SEC" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "SEC", { userId: s.owner.id, role: "lead" });
    await restrictProject(secret.id);
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Open ticket" });
    await createTicket({ projectId: secret.id, reporterId: s.owner.id, title: "Secret ticket" });

    expect(await countTickets(s.memberCtx, s.workspace.id)).toBe(1);
    expect(await countTickets(s.ownerCtx, s.workspace.id)).toBe(2);
    expect(await countTickets(s.memberCtx, s.workspace.id, "ENG")).toBe(1);
  });

  it("summarizes direct-child counts and points on the parent ticket (A1 epics)", async () => {
    const s = await setup();
    const epic = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Platform epic",
      type: "epic",
      estimate: 20,
    });
    await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Child done",
      parentId: epic.id,
      estimate: 3,
      status: "done",
    });
    const open = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Child open",
      parentId: epic.id,
      estimate: 5,
    });
    const rows = await listTickets(s.ownerCtx, s.workspace.id, "ENG");
    const epicRow = rows.find((row) => row.id === epic.id);
    expect(epicRow).toMatchObject({ childTotal: 2, childDone: 1, childPoints: 8, childDonePoints: 3 });
    const openRow = rows.find((row) => row.id === open.id);
    expect(openRow?.parentId).toBe(epic.id);
    expect(openRow).toMatchObject({ childTotal: 0, childPoints: 0 });
  });

  it("rejects outsiders with not found, like listTickets", async () => {
    const s = await setup();
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(countTickets(outsiderCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("saved view sharing", () => {
  it("shares views with workspace members; only the creator can unshare or delete", async () => {
    const s = await setup();
    const saved = await saveSavedFilter(s.ownerCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Team bugs",
      query: { chips: ["bug"], query: "" },
      shared: true,
    });
    expect(saved).toMatchObject({ shared: true, mine: true });

    const memberSees = await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id);
    expect(memberSees).toHaveLength(1);
    expect(memberSees[0]).toMatchObject({ label: "Team bugs", shared: true, mine: false });

    await expect(deleteSavedFilter(s.memberCtx, s.workspace.id, saved.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(setSavedFilterShared(s.memberCtx, s.workspace.id, saved.id, false)).rejects.toBeInstanceOf(NotFoundError);

    await setSavedFilterShared(s.ownerCtx, s.workspace.id, saved.id, false);
    expect(await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id)).toEqual([]);

    const deleted = await deleteSavedFilter(s.ownerCtx, s.workspace.id, saved.id);
    expect(deleted.id).toBe(saved.id);
    expect(await listSavedFilters(s.ownerCtx, s.workspace.id, s.project.id)).toEqual([]);
  });

  it("keeps private views invisible to other members", async () => {
    const s = await setup();
    await saveSavedFilter(s.ownerCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Private",
      query: { chips: [], query: "x" },
    });
    expect(await listSavedFilters(s.memberCtx, s.workspace.id, s.project.id)).toEqual([]);
    expect(await listSavedFilters(s.ownerCtx, s.workspace.id, s.project.id)).toHaveLength(1);
  });
});
