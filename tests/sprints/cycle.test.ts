import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projects as P, projectMembers } from "@/db/schema/projects";
import { sprintTicketHistory as H, sprints as S } from "@/db/schema/sprints";
import type { Ctx } from "@/lib/permissions/can";
import { getScoped, updateSettings } from "@/lib/projects/service";
import { getRecentVelocityAverage } from "@/lib/reports/velocity";
import { nextCycleWindow, nextSprintName, runCycleAutomation } from "@/lib/sprints/cycle";
import { completeSprint, createSprint, startSprint } from "@/lib/sprints/lifecycle";
import { listTickets } from "@/lib/tickets/read-model";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const TODAY = new Date("2026-12-11T08:00:00Z");

async function setup(cycleEnabled = true) {
  const owner = await createUser({ name: "Ada Owner" });
  const member = await createUser({ name: "Mo Member" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  if (cycleEnabled) {
    await db.update(P).set({ cycleEnabled: true, cycleWeeks: 2 }).where(eq(P.id, project.id));
  }
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  return { owner, member, workspace, project, ownerCtx };
}

async function allSprints(projectId: string) {
  return db.select().from(S).where(eq(S.projectId, projectId)).orderBy(S.startDate);
}

beforeEach(async () => {
  await resetTestDb();
});

describe("cycle helpers", () => {
  it("computes the next contiguous window, clamped to today", () => {
    expect(nextCycleWindow("2026-12-10", 2, "2026-12-11")).toEqual({ startDate: "2026-12-11", endDate: "2026-12-24" });
    expect(nextCycleWindow("2026-11-01", 1, "2026-12-11")).toEqual({ startDate: "2026-12-11", endDate: "2026-12-17" });
    expect(nextCycleWindow(null, 3, "2026-12-11")).toEqual({ startDate: "2026-12-11", endDate: "2026-12-31" });
  });

  it("increments trailing sprint numbers", () => {
    expect(nextSprintName("Sprint 12", 3)).toBe("Sprint 13");
    expect(nextSprintName("Alpha", 2)).toBe("Alpha 3");
    expect(nextSprintName(null, 0)).toBe("Sprint 1");
  });
});

describe("cycle settings", () => {
  it("persists cycle fields and rejects out-of-range lengths", async () => {
    const s = await setup(false);
    const updated = await updateSettings(s.ownerCtx, s.workspace.id, "ENG", { cycleEnabled: true, cycleWeeks: 3 });
    expect(updated).toMatchObject({ cycleEnabled: true, cycleWeeks: 3 });
    expect((await getScoped(s.ownerCtx, s.workspace.id, "ENG")).cycleWeeks).toBe(3);

    await expect(updateSettings(s.ownerCtx, s.workspace.id, "ENG", { cycleWeeks: 0 })).rejects.toThrow(/between 1 and 12/i);
    await expect(updateSettings(s.ownerCtx, s.workspace.id, "ENG", { cycleWeeks: 13 })).rejects.toThrow(/between 1 and 12/i);
  });
});

describe("runCycleAutomation (B6)", () => {
  it("creates the first sprint when none exists and is idempotent", async () => {
    const s = await setup();
    const first = await runCycleAutomation(TODAY);
    expect(first).toMatchObject({ projects: 1, created: 1, completed: 0 });

    const sprints = await allSprints(s.project.id);
    expect(sprints).toHaveLength(1);
    expect(sprints[0]).toMatchObject({ name: "Sprint 1", state: "planned", startDate: "2026-12-11", endDate: "2026-12-24" });

    const second = await runCycleAutomation(TODAY);
    expect(second).toMatchObject({ created: 0, completed: 0 });
    expect(await allSprints(s.project.id)).toHaveLength(1);
  });

  it("does nothing for projects without cycle automation", async () => {
    const s = await setup(false);
    expect(await runCycleAutomation(TODAY)).toMatchObject({ projects: 0, created: 0, completed: 0 });
    expect(await allSprints(s.project.id)).toHaveLength(0);
  });

  it("keeps one planned sprint ahead of a running sprint", async () => {
    const s = await setup();
    const active = await createSprint(s.ownerCtx, s.workspace.id, "ENG", {
      name: "Sprint 12",
      startDate: "2026-12-01",
      endDate: "2026-12-12",
    });
    await startSprint(s.ownerCtx, s.workspace.id, "ENG", active.id);

    const result = await runCycleAutomation(TODAY);
    expect(result).toMatchObject({ created: 1, completed: 0 });

    const sprints = await allSprints(s.project.id);
    expect(sprints).toHaveLength(2);
    expect(sprints.find((row) => row.state === "planned")).toMatchObject({
      name: "Sprint 13",
      startDate: "2026-12-13",
      endDate: "2026-12-26",
    });
    expect(sprints.find((row) => row.id === active.id)?.state).toBe("active");
  });

  it("completes an ended sprint into a newly created next sprint and rolls work over", async () => {
    const s = await setup();
    const active = await createSprint(s.ownerCtx, s.workspace.id, "ENG", {
      name: "Sprint 12",
      startDate: "2026-11-30",
      endDate: "2026-12-10",
    });
    await startSprint(s.ownerCtx, s.workspace.id, "ENG", active.id);
    const done = await createTicket({ projectId: s.project.id, sprintId: active.id, status: "done", estimate: 3 });
    const open = await createTicket({ projectId: s.project.id, sprintId: active.id, estimate: 5 });

    const result = await runCycleAutomation(TODAY);
    expect(result).toMatchObject({ created: 1, completed: 1 });

    const sprints = await allSprints(s.project.id);
    const next = sprints.find((row) => row.state === "planned");
    expect(next).toMatchObject({ name: "Sprint 13", startDate: "2026-12-11", endDate: "2026-12-24" });
    expect(sprints.find((row) => row.id === active.id)?.state).toBe("completed");

    const rows = await listTickets(s.ownerCtx, s.workspace.id, "ENG", { limit: 50 });
    expect(rows.find((row) => row.id === open.id)?.sprintId).toBe(next?.id);
    expect(rows.find((row) => row.id === done.id)?.sprintId).toBe(active.id);

    const history = await db.select().from(H).where(eq(H.ticketId, open.id));
    expect(history[0]?.outcome).toBe("incomplete_to_sprint");

    // A rerun the same day neither completes again nor creates another sprint.
    expect(await runCycleAutomation(TODAY)).toMatchObject({ created: 0, completed: 0 });
    expect(await allSprints(s.project.id)).toHaveLength(2);
  });

  it("rolls an ended sprint into the existing next planned sprint without creating one", async () => {
    const s = await setup();
    const active = await createSprint(s.ownerCtx, s.workspace.id, "ENG", {
      name: "Sprint 12",
      startDate: "2026-11-30",
      endDate: "2026-12-10",
    });
    const planned = await createSprint(s.ownerCtx, s.workspace.id, "ENG", {
      name: "Sprint 13",
      startDate: "2026-12-14",
      endDate: "2026-12-27",
    });
    await startSprint(s.ownerCtx, s.workspace.id, "ENG", active.id);
    const open = await createTicket({ projectId: s.project.id, sprintId: active.id });

    const result = await runCycleAutomation(TODAY);
    expect(result).toMatchObject({ created: 0, completed: 1 });

    const rows = await listTickets(s.ownerCtx, s.workspace.id, "ENG", { limit: 50 });
    expect(rows.find((row) => row.id === open.id)?.sprintId).toBe(planned.id);
    expect(await allSprints(s.project.id)).toHaveLength(2);
  });

  it("skips an undated active sprint", async () => {
    const s = await setup();
    const active = await createSprint(s.ownerCtx, s.workspace.id, "ENG", { name: "Open-ended" });
    await startSprint(s.ownerCtx, s.workspace.id, "ENG", active.id);

    const result = await runCycleAutomation(TODAY);
    expect(result).toMatchObject({ created: 0, completed: 0, skipped: 1 });
    const sprints = await allSprints(s.project.id);
    expect(sprints).toHaveLength(1);
    expect(sprints[0]?.state).toBe("active");
  });
});

describe("recent velocity average", () => {
  it("averages the last three completed sprints and is zero without history", async () => {
    const s = await setup(false);
    expect(await getRecentVelocityAverage(s.ownerCtx, s.workspace.id, "ENG")).toBe(0);

    for (const [index, points] of [10, 20, 30, 40].entries()) {
      const sprint = await createSprint(s.ownerCtx, s.workspace.id, "ENG", { name: `Sprint ${index + 1}` });
      await startSprint(s.ownerCtx, s.workspace.id, "ENG", sprint.id);
      await createTicket({ projectId: s.project.id, sprintId: sprint.id, status: "done", estimate: points });
      await completeSprint(s.ownerCtx, s.workspace.id, "ENG", sprint.id, { destination: "backlog" });
    }

    expect(await getRecentVelocityAverage(s.ownerCtx, s.workspace.id, "ENG", 3)).toBe(30);
    expect(await getRecentVelocityAverage(s.ownerCtx, s.workspace.id, "ENG", 2)).toBe(35);
  });
});

describe("cycle actor selection", () => {
  it("skips a lead who cannot see a restricted project and acts as an owner instead", async () => {
    const s = await setup();
    // Restrict the project to the owner; the lead pointer names an unlisted member.
    await db.insert(projectMembers).values({ projectId: s.project.id, userId: s.owner.id, role: "lead" });
    await db.update(P).set({ leadId: s.member.id }).where(eq(P.id, s.project.id));

    const result = await runCycleAutomation(TODAY);
    expect(result).toMatchObject({ projects: 1, created: 1, skipped: 0 });
    expect(await allSprints(s.project.id)).toHaveLength(1);
  });
});
