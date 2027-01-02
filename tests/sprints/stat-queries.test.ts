import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateTicketAction } from "@/app/actions/tickets";
import { db } from "@/db/index";
import { sprintTicketHistory as H } from "@/db/schema/sprints";
import { tickets as I, ticketEvents as IE } from "@/db/schema/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { sprintBurndown } from "@/lib/sprints/burndown";
import { completeSprint, createSprint, startSprint } from "@/lib/sprints/lifecycle";
import { getActiveSprint, listActiveForWorkspace, listForProject } from "@/lib/sprints/queries";
import { sprintReportData } from "@/lib/sprints/report";
import { sprintPointTotals } from "@/lib/sprints/scope";
import { create } from "@/lib/tickets/create";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const dayOffset = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id, slug: "other" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherProject = await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  const outsiderCtx: Ctx = {
    userId: outsider.id,
    memberships: new Map(),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  return {
    owner,
    member,
    outsider,
    workspace,
    otherWorkspace,
    project,
    otherProject,
    ownerCtx,
    memberCtx: ctxFor(member.id, "member"),
    outsiderCtx,
  };
}

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("sprint stat queries", () => {
  it("returns current ticket and point totals for an active sprint across all three queries", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Active",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    await createTicket({ projectId: s.project.id, sprintId: sprint.id, status: "done", estimate: 3 });
    await createTicket({ projectId: s.project.id, sprintId: sprint.id, estimate: 5 });
    await createTicket({ projectId: s.project.id, sprintId: sprint.id });

    const active = await getActiveSprint(s.ownerCtx, s.workspace.id, s.project.key);
    expect(active).toMatchObject({ id: sprint.id, incompleteCount: 2, totalPoints: 8, completedPoints: 3 });
    expect(await listActiveForWorkspace(s.ownerCtx, s.workspace.id)).toEqual([
      expect.objectContaining({ id: sprint.id, pointsCommitted: 8, pointsCompleted: 3 }),
    ]);
    expect(await listForProject(s.ownerCtx, s.workspace.id, s.project.key)).toEqual([
      expect.objectContaining({ id: sprint.id, ticketCount: 3, openCount: 2, pointsCommitted: 8, pointsCompleted: 3 }),
    ]);

    // Every progress number must match the history-based sprint report.
    const report = await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    expect(active?.totalPoints).toBe(report.committedPoints);
    expect(active?.completedPoints).toBe(report.completedPoints);
  });

  it("uses estimateAtAdd snapshots, not estimates edited after the sprint starts", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Snapshots",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Snapshot", estimate: 3, sprintId: sprint.id });
    await signInAs(s.owner.id);
    const updated = await updateTicketAction({ workspaceId: s.workspace.id, key: `ENG-${ticket.number}`, estimate: 8 });
    expect(updated.ok).toBe(true);

    const active = await getActiveSprint(s.ownerCtx, s.workspace.id, s.project.key);
    expect(active?.totalPoints).toBe(3); // snapshot, not the edited 8
    expect((await listForProject(s.ownerCtx, s.workspace.id, s.project.key))[0]?.pointsCommitted).toBe(3);
    expect((await listActiveForWorkspace(s.ownerCtx, s.workspace.id))[0]?.pointsCommitted).toBe(3);
    expect((await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id)).committedPoints).toBe(3);
  });

  it("counts tickets that joined late and keeps removed tickets in committed scope", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Scope",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    const base = await createTicket({ projectId: s.project.id, sprintId: sprint.id, estimate: 2 });
    await createTicket({ projectId: s.project.id, sprintId: sprint.id, estimate: 4 });

    // Simulate a ticket that joined after start and one removed mid-sprint.
    const late = await createTicket({ projectId: s.project.id, estimate: 3 });
    const removed = await createTicket({ projectId: s.project.id, estimate: 1 });
    await db.insert(H).values([
      { sprintId: sprint.id, ticketId: late.id, estimateAtAdd: "3", addedAt: new Date() },
      { sprintId: sprint.id, ticketId: removed.id, estimateAtAdd: "1", addedAt: new Date() },
    ]);
    await db
      .update(H)
      .set({ removedAt: new Date() })
      .where(and(eq(H.sprintId, sprint.id), eq(H.ticketId, removed.id), isNull(H.removedAt)));
    await db.update(I).set({ sprintId: null }).where(eq(I.id, removed.id));
    expect(base.number).toBeGreaterThan(0);

    const expected = 2 + 4 + 3 + 1;
    const active = await getActiveSprint(s.ownerCtx, s.workspace.id, s.project.key);
    const report = await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    expect(report.committedPoints).toBe(expected);
    expect(active?.totalPoints).toBe(expected);
    expect((await listForProject(s.ownerCtx, s.workspace.id, s.project.key))[0]?.pointsCommitted).toBe(expected);
    expect((await listActiveForWorkspace(s.ownerCtx, s.workspace.id))[0]?.pointsCommitted).toBe(expected);
  });

  it("agrees with the report and burndown when a done ticket was removed mid-sprint", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Removed done",
      startDate: dayOffset(-10),
      endDate: dayOffset(10),
    });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    const doneInside = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Done inside",
      status: "done",
      estimate: 3,
      sprintId: sprint.id,
    });
    const removedDone = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Removed done",
      status: "done",
      estimate: 4,
      sprintId: sprint.id,
    });
    expect(doneInside.number).toBeGreaterThan(0);
    await db
      .update(H)
      .set({ removedAt: new Date() })
      .where(and(eq(H.sprintId, sprint.id), eq(H.ticketId, removedDone.id), isNull(H.removedAt)));
    await db.update(I).set({ sprintId: null }).where(eq(I.id, removedDone.id));

    const report = await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    const active = await getActiveSprint(s.ownerCtx, s.workspace.id, s.project.key);
    expect(report.committedPoints).toBe(7);
    expect(report.completedPoints).toBe(3); // the removed-done ticket is not counted as completed
    expect(active?.totalPoints).toBe(7);
    expect(active?.completedPoints).toBe(3);
    expect((await listActiveForWorkspace(s.ownerCtx, s.workspace.id))[0]).toMatchObject({ pointsCommitted: 7, pointsCompleted: 3 });

    const burndown = await sprintBurndown(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    // Burndown records actuals on weekdays on or before today. Tickets created
    // today only burn down when today is a weekday; on a weekend the last actual
    // is Friday's snapshot (committed scope, before today's completion).
    const actuals = burndown.map((point) => point.actual).filter((value): value is number => value !== null);
    const weekdayToday = new Date().getUTCDay() !== 0 && new Date().getUTCDay() !== 6;
    expect(actuals.at(-1)).toBe(weekdayToday ? report.committedPoints - report.completedPoints : report.committedPoints);
  });

  it("uses estimateAtEnd on completed history rows after a sprint is completed", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Finish",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Done", estimate: 3, sprintId: sprint.id, status: "done" });
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Open", estimate: 5, sprintId: sprint.id });
    await completeSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id, { destination: "backlog" });
    await db
      .update(H)
      .set({ estimateAtEnd: "7" })
      .where(and(eq(H.sprintId, sprint.id), eq(H.outcome, "completed")));

    const report = await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    expect(report.committedPoints).toBe(8);
    expect(report.completedPoints).toBe(7);
    const points = await sprintPointTotals(s.workspace.id, [sprint.id]);
    expect(points.get(sprint.id)).toEqual({ committed: 8, completed: 7 });
    expect((await listForProject(s.ownerCtx, s.workspace.id, s.project.key)).find((row) => row.id === sprint.id)).toMatchObject({
      pointsCommitted: 8,
      pointsCompleted: 7,
    });
  });

  it("keeps per-sprint totals separate and scopes them to the workspace", async () => {
    const s = await setup();
    const first = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, { name: "One" });
    const second = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, { name: "Two" });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, first.id);
    await createTicket({ projectId: s.project.id, sprintId: first.id, status: "done", estimate: 3 });
    await createTicket({ projectId: s.project.id, sprintId: second.id, estimate: 9 });

    const rows = await listForProject(s.ownerCtx, s.workspace.id, s.project.key);
    expect(rows.find((row) => row.id === first.id)).toMatchObject({ pointsCommitted: 3, pointsCompleted: 3 });
    expect(rows.find((row) => row.id === second.id)).toMatchObject({ pointsCommitted: 9, pointsCompleted: 0 });

    // A sprint id from another workspace yields no totals.
    const outsider = await createUser();
    const foreign = await createWorkspace({ ownerId: outsider.id });
    const foreignProject = await createProject({ workspaceId: foreign.id, key: "ENG" });
    const foreignSprint = await createSprint(
      {
        userId: outsider.id,
        memberships: new Map([[foreign.id, "owner"]]),
        projectRoles: new Map(),
        restrictedProjects: new Set(),
        systemRole: "user",
      },
      foreign.id,
      "ENG",
      { name: "Foreign" },
    );
    await createTicket({ projectId: foreignProject.id, sprintId: foreignSprint.id, estimate: 42 });
    expect((await sprintPointTotals(s.workspace.id, [first.id, foreignSprint.id])).get(foreignSprint.id)).toEqual({
      committed: 0,
      completed: 0,
    });
    expect(await listActiveForWorkspace(s.ownerCtx, s.workspace.id)).toHaveLength(1);
  });

  it("refuses unauthorized and outsider callers", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, { name: "Private" });
    await expect(getActiveSprint(s.outsiderCtx, s.workspace.id, s.project.key)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listActiveForWorkspace(s.outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listForProject(s.outsiderCtx, s.workspace.id, s.project.key)).rejects.toBeInstanceOf(NotFoundError);
    expect((await sprintPointTotals(s.workspace.id, [sprint.id])).get(sprint.id)).toEqual({ committed: 0, completed: 0 });
    expect(await getActiveSprint(s.memberCtx, s.workspace.id, s.project.key)).toBeNull();
  });
});
