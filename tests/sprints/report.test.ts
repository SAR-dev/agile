import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateTicketAction } from "@/app/actions/tickets";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { completeSprint, createSprint, startSprint } from "@/lib/sprints/lifecycle";
import { sprintReportData } from "@/lib/sprints/report";
import { create } from "@/lib/tickets/create";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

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

async function setup() {
  const owner = await createUser({ name: "Ada Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const { token } = await createSession(owner.id);
  state.jar.set(SESSION_COOKIE, token);
  return { owner, workspace, project, ownerCtx };
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("sprintReportData (A1 history-based report)", () => {
  it("counts completions and carryover from history after completion moves tickets out", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Report sprint",
      startDate: dayOffset(-10),
      endDate: dayOffset(10),
    });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Done inside", estimate: 3, sprintId: sprint.id, status: "done" });
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Open inside", estimate: 5, sprintId: sprint.id });
    await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Also rolls over", estimate: 2, sprintId: sprint.id });

    await completeSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id, { destination: "backlog" });
    const report = await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    expect(report.hasHistory).toBe(true);
    expect(report.scopeSize).toBe(3);
    expect(report.committedPoints).toBe(10);
    expect(report.completedTickets).toBe(1);
    expect(report.completedPoints).toBe(3);
    expect(report.carriedOver).toBe(2);
  });

  it("lists mid-sprint additions and removals as scope changes", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Scope sprint",
      startDate: dayOffset(-10),
      endDate: dayOffset(10),
    });
    await startSprint(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    // Joins after the sprint started (recorded by the real create/update paths).
    const joined = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Joined late", estimate: 4, sprintId: sprint.id });
    const left = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Left early", estimate: 2, sprintId: sprint.id });
    const result = await updateTicketAction({ workspaceId: s.workspace.id, key: `ENG-${left.number}`, sprintId: null });
    expect(result.ok).toBe(true);

    const report = await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    const byTicket = new Map(report.scopeChanges.map((change) => [change.ticketId, change]));
    expect(byTicket.get(joined.id)).toMatchObject({ change: "added", points: 4 });
    expect(byTicket.get(left.id)).toMatchObject({ change: "removed", points: 2 });
    expect(report.removedEntries.map((entry) => entry.ticketId)).toEqual([left.id]);
  });

  it("counts a same-sprint completion with no history rows as partial history", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Legacy sprint",
      startDate: dayOffset(-5),
      endDate: dayOffset(5),
    });
    await createTicket({ projectId: s.project.id, sprintId: sprint.id, status: "done", estimate: 3 });
    await createTicket({ projectId: s.project.id, sprintId: sprint.id, estimate: 5 });

    const report = await sprintReportData(s.ownerCtx, s.workspace.id, s.project.key, sprint.id);
    expect(report.hasHistory).toBe(false);
    expect(report.committedPoints).toBe(8);
    expect(report.completedTickets).toBe(1);
    expect(report.completedPoints).toBe(3);
    expect(report.scopeChanges).toEqual([]);
  });

  it("closes outsiders with not found", async () => {
    const s = await setup();
    const outsider = await createUser({ name: "Ot Outsider" });
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, s.project.key, {
      name: "Closed",
      startDate: dayOffset(-1),
      endDate: dayOffset(1),
    });
    const strangerCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(sprintReportData(strangerCtx, s.workspace.id, s.project.key, sprint.id)).rejects.toThrow("Not found");
  });
});
