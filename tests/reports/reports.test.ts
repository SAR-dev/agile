import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "@/lib/permissions/can";
import { cumulativeFlow, getCumulativeFlow } from "@/lib/reports/cumulative-flow";
import { getWorkspaceFeed } from "@/lib/reports/dashboard";
import { getVelocity } from "@/lib/reports/velocity";
import { completeSprint, createSprint, startSprint } from "@/lib/sprints/lifecycle";
import { create } from "@/lib/tickets/create";
import { saveSavedFilter } from "@/lib/tickets/saved-filters";
import { update } from "@/lib/tickets/update";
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
  return {
    owner,
    member,
    workspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("cumulativeFlow (pure)", () => {
  it("counts categories per day across creations and transitions", () => {
    const points = cumulativeFlow(
      [
        {
          createdAt: "2026-12-08T10:00:00Z",
          currentCategory: "done",
          events: [
            { at: "2026-12-09T10:00:00Z", fromCategory: "todo", toCategory: "doing" },
            { at: "2026-12-10T10:00:00Z", fromCategory: "doing", toCategory: "done" },
          ],
        },
        { createdAt: "2026-12-09T09:00:00Z", currentCategory: "todo", events: [] },
        { createdAt: "2026-12-20T09:00:00Z", currentCategory: "todo", events: [] },
      ],
      3,
      "2026-12-10T12:00:00Z",
    );
    expect(points).toEqual([
      { day: "2026-12-08", todo: 1, doing: 0, done: 0 },
      { day: "2026-12-09", todo: 1, doing: 1, done: 0 },
      { day: "2026-12-10", todo: 1, doing: 0, done: 1 },
    ]);
  });
});

describe("velocity", () => {
  it("sums completed points per finished sprint from history", async () => {
    const s = await setup();
    const sprint = await createSprint(s.ownerCtx, s.workspace.id, "ENG", { name: "Sprint A" });
    await startSprint(s.ownerCtx, s.workspace.id, "ENG", sprint.id);
    const done = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Done work", estimate: 5 });
    const open = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Open work", estimate: 3 });
    await update(s.ownerCtx, s.workspace.id, `ENG-${done.number}`, { sprintId: sprint.id });
    await update(s.ownerCtx, s.workspace.id, `ENG-${done.number}`, { status: "done" });
    await update(s.ownerCtx, s.workspace.id, `ENG-${open.number}`, { sprintId: sprint.id });
    await completeSprint(s.ownerCtx, s.workspace.id, "ENG", sprint.id, { destination: "backlog" });

    const velocity = await getVelocity(s.ownerCtx, s.workspace.id, "ENG");
    expect(velocity).toHaveLength(1);
    expect(velocity[0]).toMatchObject({ name: "Sprint A", points: 5, tickets: 1 });
  });
});

describe("cumulative flow loader", () => {
  it("derives today's counts from status_changed events", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, { title: "Flow probe", projectKey: "ENG", type: "task" });
    await update(s.ownerCtx, s.workspace.id, created.key, { status: "done" });

    const flow = await getCumulativeFlow(s.ownerCtx, s.workspace.id, "ENG", 7);
    expect(flow).toHaveLength(7);
    expect(flow.at(-1)).toMatchObject({ todo: 0, doing: 0, done: 1 });
  });
});

describe("workspace feed", () => {
  it("collects recent activity and saved views for Home", async () => {
    const s = await setup();
    await create(s.ownerCtx, s.workspace.id, { title: "My task", projectKey: "ENG", type: "task", assigneeId: s.owner.id });

    await saveSavedFilter(s.ownerCtx, {
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Shared bugs",
      query: { chips: ["bug"], query: "" },
      shared: true,
    });

    const feed = await getWorkspaceFeed(s.ownerCtx, s.workspace.id);
    expect(feed.recentActivity.some((row) => row.title === "My task" && typeof row.actorName === "string")).toBe(true);
    expect(feed.savedViews[0]).toMatchObject({ label: "Shared bugs", shared: true, mine: true, params: { type: "bug" } });

    const memberFeed = await getWorkspaceFeed(s.memberCtx, s.workspace.id);
    expect(memberFeed.savedViews[0]).toMatchObject({ label: "Shared bugs", mine: false });
  });
});
