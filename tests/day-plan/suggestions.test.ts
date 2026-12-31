import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sprints } from "@/db/schema/sprints";
import { todos } from "@/db/schema/todos";
import { addItem } from "@/lib/day-plan/service";
import { planSuggestions } from "@/lib/day-plan/suggestions";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb, testDb } from "../factories/test-db";
import { createSprint, createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const DAY = "2026-12-22";
const utc = { timeZone: "UTC" };

async function setup() {
  const owner = await createUser({ name: "Owner One" });
  const member = await createUser({ name: "Member Two" });
  const outsider = await createUser({ name: "Outsider Three" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx = (user: typeof owner, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    outsider,
    workspace,
    project,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    outsiderCtx: ctx(outsider, "owner", otherWorkspace.id),
  };
}

const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

beforeEach(async () => {
  await resetTestDb();
});

describe("planSuggestions", () => {
  it("groups assigned in-progress, active-sprint, overdue and to-do work", async () => {
    const s = await setup();
    const sprint = await createSprint({ projectId: s.project.id });
    await testDb.update(sprints).set({ state: "active" }).where(eq(sprints.id, sprint.id));

    const inProgress = await createTicket({
      projectId: s.project.id,
      title: "In progress work",
      assigneeId: s.owner.id,
      status: "in_progress",
    });
    const sprintWork = await createTicket({
      projectId: s.project.id,
      title: "Sprint work",
      assigneeId: s.owner.id,
      sprintId: sprint.id,
    });
    const overdue = await createTicket({
      projectId: s.project.id,
      title: "Overdue work",
      assigneeId: s.owner.id,
      dueDate: "2026-12-20",
    });
    await createTicket({ projectId: s.project.id, title: "Done overdue", assigneeId: s.owner.id, dueDate: "2026-12-20", status: "done" });
    await createTicket({ projectId: s.project.id, title: "Someone elses", assigneeId: s.member.id, status: "in_progress" });
    await createTicket({ projectId: s.project.id, title: "Unassigned", status: "in_progress" });
    await testDb.insert(todos).values({
      userId: s.owner.id,
      workspaceId: s.workspace.id,
      sourceType: "ticket",
      sourceId: inProgress.id,
      bodyJson: doc("From a ticket"),
    });

    const suggestions = await planSuggestions(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(suggestions.inProgress.map((hit) => hit.id)).toEqual([inProgress.id]);
    expect(suggestions.sprint.map((hit) => hit.id)).toEqual([sprintWork.id]);
    expect(suggestions.overdue.map((hit) => hit.id)).toEqual([overdue.id]);
    expect(suggestions.todos.map((hit) => hit.id)).toEqual([inProgress.id]);
    expect(suggestions.inProgress[0]?.target).toContain("In progress work");

    // The member's own suggestions contain only their ticket (and none of the owner's groups).
    const memberSuggestions = await planSuggestions(s.memberCtx, s.workspace.id, { day: DAY, ...utc });
    expect(memberSuggestions.inProgress.map((hit) => hit.target)).toEqual([expect.stringContaining("Someone elses")]);
    expect(memberSuggestions.overdue).toEqual([]);
    expect(memberSuggestions.todos).toEqual([]);
  });

  it("excludes work already on that day's plan and tickets the caller cannot open", async () => {
    const s = await setup();
    const planned = await createTicket({
      projectId: s.project.id,
      title: "Already planned",
      assigneeId: s.owner.id,
      status: "in_progress",
    });
    await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: planned.id });
    const restricted = await createTicket({
      projectId: s.project.id,
      title: "Restricted work",
      assigneeId: s.member.id,
      status: "in_progress",
    });

    const suggestions = await planSuggestions(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(suggestions.inProgress).toEqual([]);

    // A member the project is restricted from cannot be suggested its ticket, even when assigned.
    const viewer: Ctx = { ...s.memberCtx, restrictedProjects: new Set([s.project.id]) };
    const blind = await planSuggestions(viewer, s.workspace.id, { day: DAY, ...utc });
    expect(blind.inProgress).toEqual([]);
    const sighted = await planSuggestions(s.memberCtx, s.workspace.id, { day: DAY, ...utc });
    expect(sighted.inProgress.map((hit) => hit.id)).toEqual([restricted.id]);
  });

  it("keeps other workspaces out", async () => {
    const s = await setup();
    await expect(planSuggestions(s.outsiderCtx, s.workspace.id, { day: DAY, ...utc })).rejects.toThrow();
  });
});
