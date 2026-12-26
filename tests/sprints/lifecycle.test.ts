import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { completeSprintAction, createSprintAction, deleteSprintAction, startSprintAction, updateSprintAction } from "@/app/actions/sprints";
import { updateTicketAction } from "@/app/actions/tickets";
import { db } from "@/db/index";
import { sprints, sprintTicketHistory } from "@/db/schema/sprints";
import { tickets as ticketsTable } from "@/db/schema/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { sprintBurndown } from "@/lib/sprints/burndown";
import { completeSprint, createSprint, deleteSprint, startSprint } from "@/lib/sprints/lifecycle";
import { listForProject, sprintCarryoverCount } from "@/lib/sprints/queries";
import { create } from "@/lib/tickets/create";
import { listTickets } from "@/lib/tickets/read-model";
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

const dayOffset = (days: number) => {
  const date = new Date(Date.now() + days * 86_400_000);
  return date.toISOString().slice(0, 10);
};

async function setup() {
  const owner = await createUser({ name: "Ada Owner" });
  const member = await createUser({ name: "Mo Member" });
  const outsider = await createUser({ name: "Ot Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id, slug: "other" });
  await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });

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
    strangerCtx: { userId: outsider.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() } as Ctx,
  };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("sprint CRUD", () => {
  it("plans a sprint and reports its totals", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, {
      name: "Sprint 12",
      goal: "Ship it",
      startDate: dayOffset(-7),
      endDate: dayOffset(7),
    });

    expect(sprint).toMatchObject({ name: "Sprint 12", goal: "Ship it", state: "planned", ticketCount: 0 });

    await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: 3, status: "done" });
    await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: 5 });
    await createTicket({ projectId: project.id, title: "Backlog only", estimate: 8 });

    const [row] = await listForProject(ownerCtx, workspace.id, project.key);
    expect(row).toMatchObject({ ticketCount: 2, openCount: 1, pointsCommitted: 8, pointsCompleted: 3 });
  });

  it("rejects an empty name and an end date before the start", async () => {
    const { ownerCtx, workspace, project } = await setup();
    await expect(createSprint(ownerCtx, workspace.id, project.key, { name: "   " })).rejects.toThrow(/name/i);
    await expect(
      createSprint(ownerCtx, workspace.id, project.key, { name: "Bad", startDate: "2026-12-10", endDate: "2026-12-01" }),
    ).rejects.toThrow(/before the start/i);
    await expect(createSprint(ownerCtx, workspace.id, project.key, { name: "Bad", startDate: "yesterday" })).rejects.toThrow();
  });

  it("refuses a caller outside the workspace", async () => {
    const { strangerCtx, workspace, project } = await setup();
    await expect(createSprint(strangerCtx, workspace.id, project.key, { name: "Nope" })).rejects.toThrow("Not found");
  });

  it("deletes only a planned sprint that has no tickets", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const planned = await createSprint(ownerCtx, workspace.id, project.key, { name: "Empty" });
    const withTickets = await createSprint(ownerCtx, workspace.id, project.key, { name: "Used" });
    await createTicket({ projectId: project.id, sprintId: withTickets.id });

    expect(await deleteSprint(ownerCtx, workspace.id, project.key, planned.id)).toEqual({ id: planned.id });
    await expect(deleteSprint(ownerCtx, workspace.id, project.key, withTickets.id)).rejects.toThrow(/Move its tickets/i);
  });
});

describe("sprint lifecycle: planned → active → completed", () => {
  it("enforces a single active sprint per project", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const first = await createSprint(ownerCtx, workspace.id, project.key, { name: "First" });
    const second = await createSprint(ownerCtx, workspace.id, project.key, { name: "Second" });

    await startSprint(ownerCtx, workspace.id, project.key, first.id);
    await expect(startSprint(ownerCtx, workspace.id, project.key, second.id)).rejects.toThrow(/already active/i);

    const [row] = await listForProject(ownerCtx, workspace.id, project.key);
    expect(row?.state).toBe("active");

    await completeSprint(ownerCtx, workspace.id, project.key, first.id, { destination: "backlog" });
    const started = await startSprint(ownerCtx, workspace.id, project.key, second.id);
    expect(started.state).toBe("active");
  });

  it("the database itself enforces one active sprint per project (partial unique index)", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const first = await createSprint(ownerCtx, workspace.id, project.key, { name: "First" });
    const second = await createSprint(ownerCtx, workspace.id, project.key, { name: "Second" });
    await startSprint(ownerCtx, workspace.id, project.key, first.id);

    // Bypass the service check entirely: the race window the friendly error
    // in startSprint depends on, closed by sprints_one_active_per_project_idx.
    let code: string | undefined;
    try {
      await db.update(sprints).set({ state: "active" }).where(eq(sprints.id, second.id));
    } catch (error) {
      code = (error as { cause?: { code?: string } }).cause?.code;
    }
    expect(code).toBe("23505");
  });

  it("will not start or complete the wrong state", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, { name: "Planned" });
    await expect(completeSprint(ownerCtx, workspace.id, project.key, sprint.id, { destination: "backlog" })).rejects.toThrow(
      /Start the sprint/i,
    );
    await startSprint(ownerCtx, workspace.id, project.key, sprint.id);
    await completeSprint(ownerCtx, workspace.id, project.key, sprint.id, { destination: "backlog" });
    await expect(startSprint(ownerCtx, workspace.id, project.key, sprint.id)).rejects.toThrow(/already completed/i);
    await expect(completeSprint(ownerCtx, workspace.id, project.key, sprint.id, { destination: "backlog" })).rejects.toThrow(
      /already completed/i,
    );
  });

  it("moves unfinished tickets to the backlog and records history", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, { name: "Closing" });
    await startSprint(ownerCtx, workspace.id, project.key, sprint.id);
    const doneTicket = await createTicket({ projectId: project.id, sprintId: sprint.id, status: "done", estimate: 3 });
    const openTicket = await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: 5 });

    const result = await completeSprint(ownerCtx, workspace.id, project.key, sprint.id, { destination: "backlog" });
    expect(result).toMatchObject({ completed: 1, moved: 1, targetSprintId: null });

    const [row] = await listForProject(ownerCtx, workspace.id, project.key);
    expect(row?.state).toBe("completed");

    const [doneRow, openRow] = await listTickets(ownerCtx, workspace.id, "ENG", { limit: 50 }).then((rows) => [
      rows.find((ticket) => ticket.id === doneTicket.id),
      rows.find((ticket) => ticket.id === openTicket.id),
    ]);
    // Completed tickets stay in the sprint; unfinished ones are rolled to the backlog.
    expect(doneRow?.sprintId).toBe(sprint.id);
    expect(openRow?.sprintId).toBeNull();

    const history = await db.select().from(sprintTicketHistory);
    expect(history).toHaveLength(2);
    expect(history.find((row) => row.ticketId === doneTicket.id)?.outcome).toBe("completed");
    expect(history.find((row) => row.ticketId === openTicket.id)?.outcome).toBe("incomplete_to_backlog");
    expect(history.every((row) => row.removedAt !== null)).toBe(true);
  });

  it("can roll unfinished tickets into another sprint or a new one", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const current = await createSprint(ownerCtx, workspace.id, project.key, { name: "Current" });
    const next = await createSprint(ownerCtx, workspace.id, project.key, { name: "Next" });
    await startSprint(ownerCtx, workspace.id, project.key, current.id);
    const openTicket = await createTicket({ projectId: project.id, sprintId: current.id });

    const moved = await completeSprint(ownerCtx, workspace.id, project.key, current.id, {
      destination: "next_sprint",
      nextSprintId: next.id,
    });
    expect(moved.targetSprintId).toBe(next.id);
    const rows = await listTickets(ownerCtx, workspace.id, "ENG", { limit: 50 });
    expect(rows.find((ticket) => ticket.id === openTicket.id)?.sprintId).toBe(next.id);

    // …or into a sprint created on the spot.
    const current2 = await createSprint(ownerCtx, workspace.id, project.key, { name: "Current 2" });
    await startSprint(ownerCtx, workspace.id, project.key, current2.id);
    const another = await createTicket({ projectId: project.id, sprintId: current2.id });
    const created = await completeSprint(ownerCtx, workspace.id, project.key, current2.id, {
      destination: "new_sprint",
      newSprintName: "Follow-up",
    });
    expect(created.targetSprintId).toBeTruthy();
    const after = await listTickets(ownerCtx, workspace.id, "ENG", { limit: 50 });
    expect(after.find((ticket) => ticket.id === another.id)?.sprintName).toBe("Follow-up");
  });
});

describe("ticket ↔ sprint history", () => {
  it("subtasks inherit the parent's sprint", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, { name: "Carrying" });
    const parent = await createTicket({ projectId: project.id, sprintId: sprint.id, type: "story" });

    const child = await create(ownerCtx, workspace.id, {
      projectKey: project.key,
      title: "Subtask",
      type: "subtask",
      parentId: parent.id,
    });

    expect(child.sprintId).toBe(sprint.id);
    const history = await db.select().from(sprintTicketHistory);
    expect(history).toHaveLength(1);
    expect(history[0]?.sprintId).toBe(sprint.id);
  });

  it("records a history row when an ticket joins a sprint, and closes it when it leaves", async () => {
    const { owner, ownerCtx, workspace, project } = await setup();
    await login(owner);
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, { name: "Sprint" });
    const ticket = await createTicket({ projectId: project.id, title: "Mover" });

    const joined = await updateTicketAction({ workspaceId: workspace.id, key: `ENG-${ticket.number}`, sprintId: sprint.id });
    expect(joined.ok ? "" : joined.error.message).toBe("");
    let history = await db.select().from(sprintTicketHistory);
    expect(history).toHaveLength(1);
    expect(history[0]?.removedAt).toBeNull();

    await updateTicketAction({ workspaceId: workspace.id, key: `ENG-${ticket.number}`, sprintId: null });
    history = await db.select().from(sprintTicketHistory);
    expect(history).toHaveLength(1);
    expect(history[0]?.removedAt).not.toBeNull();
    expect(history[0]?.outcome).toBeNull();
  });
});

describe("backlog ordering", () => {
  it("re-ranks an ticket when the client sends a new rank", async () => {
    const { owner, ownerCtx, workspace, project } = await setup();
    await login(owner);
    // The service allocates ranks; the raw factory would give every ticket the same one.
    const first = await create(ownerCtx, workspace.id, { projectKey: project.key, title: "First" });
    const second = await create(ownerCtx, workspace.id, { projectKey: project.key, title: "Second" });

    const before = await listTickets(ownerCtx, workspace.id, "ENG", { limit: 50 });
    expect(before[0]?.id).toBe(second.id); // newest first

    // Lift the older ticket above the newer one.
    const target = before.find((ticket) => ticket.id === first.id);
    const other = before.find((ticket) => ticket.id === second.id);
    expect(target?.rank).toBeTruthy();

    const result = await updateTicketAction({
      workspaceId: workspace.id,
      key: `ENG-${first.number}`,
      rank: rankBetween(other?.rank ?? null, null),
    });
    expect(result.ok).toBe(true);

    const after = await listTickets(ownerCtx, workspace.id, "ENG", { limit: 50 });
    expect(after[0]?.id).toBe(first.id);
  });
});

describe("burndown from history", () => {
  it("burns committed points down to zero across the sprint", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, {
      name: "Burning",
      startDate: dayOffset(-10),
      endDate: dayOffset(10),
    });
    await startSprint(ownerCtx, workspace.id, project.key, sprint.id);
    await createTicket({ projectId: project.id, sprintId: sprint.id, status: "done", estimate: 3 });
    await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: 5 });

    const points = await sprintBurndown(ownerCtx, workspace.id, project.key, sprint.id);
    expect(points.length).toBeGreaterThan(5);
    expect(points[0]?.ideal).toBe(8);
    expect(points.at(-1)?.ideal).toBe(0);
    // Days already past carry an actual value; days ahead of today do not.
    expect(points.some((point) => point.actual === 8)).toBe(true);
    expect(points.at(-1)?.actual).toBeNull();
  });

  it("weights tickets by their estimateAtAdd snapshot, not the current estimate", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, {
      name: "Snapshots",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await startSprint(ownerCtx, workspace.id, project.key, sprint.id);
    const ticket = await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: 5 });
    await db.insert(sprintTicketHistory).values({ sprintId: sprint.id, ticketId: ticket.id, estimateAtAdd: "5" });
    // Estimating up mid-sprint must not rewrite the committed scope.
    await db.update(ticketsTable).set({ estimate: "9" }).where(eq(ticketsTable.id, ticket.id));

    const points = await sprintBurndown(ownerCtx, workspace.id, project.key, sprint.id);
    expect(points[0]?.ideal).toBe(5);
  });

  it("falls back to ticket counts for points-less teams", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, {
      name: "Counts",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await startSprint(ownerCtx, workspace.id, project.key, sprint.id);
    await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: null });
    await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: null, status: "done" });

    const points = await sprintBurndown(ownerCtx, workspace.id, project.key, sprint.id);
    expect(points.length).toBeGreaterThan(3);
    expect(points[0]?.ideal).toBe(2);
    expect(points.at(-1)?.ideal).toBe(0);
  });

  it("counts only this sprint's actual rollover as carried over", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, {
      name: "Carry",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await startSprint(ownerCtx, workspace.id, project.key, sprint.id);
    await createTicket({ projectId: project.id, sprintId: sprint.id, status: "done" });
    await createTicket({ projectId: project.id, sprintId: sprint.id });
    await createTicket({ projectId: project.id, title: "Backlog ticket outside the sprint" });

    expect(await sprintCarryoverCount(ownerCtx, workspace.id, project.key, sprint.id)).toBe(0);
    await completeSprint(ownerCtx, workspace.id, project.key, sprint.id, { destination: "backlog" });
    expect(await sprintCarryoverCount(ownerCtx, workspace.id, project.key, sprint.id)).toBe(1);
  });

  it("is empty for a sprint with no tickets and closed to outsiders", async () => {
    const { ownerCtx, strangerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, {
      name: "Empty",
      startDate: dayOffset(-3),
      endDate: dayOffset(3),
    });
    expect(await sprintBurndown(ownerCtx, workspace.id, project.key, sprint.id)).toEqual([]);
    await expect(sprintBurndown(strangerCtx, workspace.id, project.key, sprint.id)).rejects.toThrow("Not found");
  });
});

describe("sprint actions: permissions", () => {
  it("rejects an unauthenticated caller and a non-member", async () => {
    const { owner, ownerCtx, outsider, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, { name: "Guarded" });

    logout();
    expect(await createSprintAction({ workspaceId: workspace.id, projectKey: project.key, name: "Nope" })).toMatchObject({
      ok: false,
      error: { code: "unauthorized" },
    });

    await login(outsider);
    const denied = await startSprintAction({ workspaceId: workspace.id, projectKey: project.key, sprintId: sprint.id });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe("not_found");

    await login(owner);
    const ok = await updateSprintAction({ workspaceId: workspace.id, projectKey: project.key, sprintId: sprint.id, name: "Renamed" });
    expect(ok.ok).toBe(true);
  });

  it("rejects a malformed complete request", async () => {
    const { owner, workspace, project } = await setup();
    await login(owner);
    const bad = await completeSprintAction({ workspaceId: workspace.id, projectKey: project.key, sprintId: "not-a-uuid" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("validation");
    expect(await deleteSprintAction({ workspaceId: workspace.id, projectKey: project.key, sprintId: "nope" })).toMatchObject({
      ok: false,
      error: { code: "validation" },
    });
  });
});

function logout() {
  state.jar.delete(SESSION_COOKIE);
}

describe("concurrent completion and rollover history", () => {
  it("completes exactly once under concurrent calls", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const sprint = await createSprint(ownerCtx, workspace.id, project.key, { name: "Race Sprint" });
    await startSprint(ownerCtx, workspace.id, project.key, sprint.id);
    const ticket = await createTicket({ projectId: project.id, sprintId: sprint.id, estimate: 3 });

    const results = await Promise.allSettled([
      completeSprint(ownerCtx, workspace.id, project.key, sprint.id, { destination: "new_sprint", newSprintName: "Follow-up" }),
      completeSprint(ownerCtx, workspace.id, project.key, sprint.id, { destination: "new_sprint", newSprintName: "Follow-up" }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // Exactly one follow-up sprint and one closed history row exist.
    const all = await listForProject(ownerCtx, workspace.id, project.key);
    expect(all.filter((row) => row.name === "Follow-up")).toHaveLength(1);
    const history = await db.select().from(sprintTicketHistory).where(eq(sprintTicketHistory.ticketId, ticket.id));
    expect(history).toHaveLength(2);
    expect(history.filter((row) => row.outcome !== null)).toHaveLength(1);
  });

  it("opens destination history for rolled-over tickets", async () => {
    const { ownerCtx, workspace, project } = await setup();
    const current = await createSprint(ownerCtx, workspace.id, project.key, { name: "Current" });
    await startSprint(ownerCtx, workspace.id, project.key, current.id);
    const target = await createSprint(ownerCtx, workspace.id, project.key, { name: "Next" });
    const ticket = await createTicket({ projectId: project.id, sprintId: current.id, estimate: 5 });

    await completeSprint(ownerCtx, workspace.id, project.key, current.id, { destination: "next_sprint", nextSprintId: target.id });

    const history = await db.select().from(sprintTicketHistory).where(eq(sprintTicketHistory.ticketId, ticket.id));
    const destRow = history.find((row) => row.sprintId === target.id);
    expect(destRow).toBeTruthy();
    expect(destRow?.removedAt).toBeNull();
    expect(Number(destRow?.estimateAtAdd)).toBe(5);
    const oldRow = history.find((row) => row.sprintId === current.id);
    expect(oldRow?.outcome).toBe("incomplete_to_sprint");
    expect(oldRow?.removedAt).toBeTruthy();
  });
});
