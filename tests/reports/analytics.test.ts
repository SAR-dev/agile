import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { sprints, sprintTicketHistory } from "@/db/schema/sprints";
import { ticketEvents, tickets, worklogs } from "@/db/schema/tickets";
import type { Ctx } from "@/lib/permissions/can";
import { type AnalyticsFilters, getAnalytics } from "@/lib/reports/analytics";
import { buildTimeline, categoryForKey, median, percentile, weekStartOf } from "@/lib/reports/timeline";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

/** Noon UTC, `days` before today — avoids midnight boundary flakiness. */
function daysAgo(days: number): Date {
  const date = new Date();
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - days);
  return date;
}

function windowStart(days: number): Date {
  const date = daysAgo(days);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

const ctxFor = (userId: string, memberships: Ctx["memberships"]): Ctx => ({
  userId,
  memberships,
  systemRole: "user",
  projectRoles: new Map(),
  restrictedProjects: new Set(),
});

async function backdateTicket(id: string, createdAt: Date, resolvedAt: Date | null = null) {
  await db.update(tickets).set({ createdAt, resolvedAt }).where(eq(tickets.id, id));
}

async function statusEvent(
  ticketId: string,
  actorId: string,
  at: Date,
  from: string,
  to: string,
  fromCategory: string,
  toCategory: string,
) {
  await db.insert(ticketEvents).values({
    ticketId,
    actorId,
    type: "status_changed",
    payload: { field: "status", from, to, fromCategory, toCategory },
    createdAt: at,
  });
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });

  // A: created 20d ago, doing at -10d, done at -4d → cycle 6d, lead 16d.
  const a = await createTicket({ projectId: project.id, reporterId: owner.id, status: "done", assigneeId: member.id, estimate: 5 });
  await backdateTicket(a.id, daysAgo(20), daysAgo(4));
  await statusEvent(a.id, member.id, daysAgo(10), "todo", "in_progress", "todo", "doing");
  await statusEvent(a.id, member.id, daysAgo(4), "in_progress", "done", "doing", "done");
  await db.insert(worklogs).values({ ticketId: a.id, userId: member.id, minutes: 300, startedOn: daysAgo(4).toISOString().slice(0, 10) });

  // B: created 30d ago, doing since -25d, still open and overdue.
  const b = await createTicket({
    projectId: project.id,
    reporterId: owner.id,
    status: "in_progress",
    assigneeId: member.id,
    estimate: 3,
    dueDate: daysAgo(1).toISOString().slice(0, 10),
  });
  await backdateTicket(b.id, daysAgo(30));
  await statusEvent(b.id, member.id, daysAgo(25), "todo", "in_progress", "todo", "doing");

  // C: created 2d ago, untouched, unassigned, no estimate but 1h logged.
  const c = await createTicket({ projectId: project.id, reporterId: owner.id, assigneeId: null });
  await backdateTicket(c.id, daysAgo(2));
  await db.insert(worklogs).values({ ticketId: c.id, userId: member.id, minutes: 60, startedOn: daysAgo(1).toISOString().slice(0, 10) });

  // D: created 15d ago, straight to done at -1d (no doing), estimate but no log.
  const d = await createTicket({ projectId: project.id, reporterId: owner.id, status: "done", assigneeId: owner.id, estimate: 2 });
  await backdateTicket(d.id, daysAgo(15), daysAgo(1));
  await statusEvent(d.id, owner.id, daysAgo(1), "todo", "done", "todo", "done");

  // Sprint 1 (completed, started -10d): A planned+completed, D planned+carried, B added then removed.
  const [sprint] = await db
    .insert(sprints)
    .values({ projectId: project.id, name: "Sprint 1", state: "completed", startedAt: daysAgo(10), completedAt: daysAgo(1) })
    .returning();
  await db.insert(sprintTicketHistory).values([
    {
      sprintId: sprint.id,
      ticketId: a.id,
      addedAt: daysAgo(20),
      removedAt: daysAgo(4),
      outcome: "completed",
      estimateAtAdd: "5.0",
      estimateAtEnd: "5.0",
    },
    {
      sprintId: sprint.id,
      ticketId: d.id,
      addedAt: daysAgo(15),
      removedAt: daysAgo(1),
      outcome: "incomplete_to_backlog",
      estimateAtAdd: "2.0",
      estimateAtEnd: "2.0",
    },
    { sprintId: sprint.id, ticketId: b.id, addedAt: daysAgo(5), removedAt: daysAgo(1), outcome: null, estimateAtAdd: "3.0" },
  ]);

  const filters: AnalyticsFilters = {
    workspaceSlug: workspace.slug,
    from: windowStart(31),
    to: new Date(Date.now() + 86_400_000),
  };
  return {
    owner,
    member,
    outsider,
    workspace,
    project,
    a,
    b,
    c,
    d,
    filters,
    ownerCtx: ctxFor(owner.id, new Map([[workspace.id, "owner"]])),
    memberCtx: ctxFor(member.id, new Map([[workspace.id, "member"]])),
    outsiderCtx: ctxFor(outsider.id, new Map()),
  };
}

beforeEach(async () => {
  // Pin "today" (a Wednesday) so the relative days below always land in the
  // same ISO weeks: on a Friday, daysAgo(4) and daysAgo(1) share one bucket.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
  await resetTestDb();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("timeline helpers", () => {
  it("computes interpolated percentiles", () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(percentile([10], 85)).toBe(10);
    expect(percentile([], 50)).toBeNull();
    expect(percentile([0, 100], 85)).toBe(85);
  });

  it("buckets weeks on UTC Mondays", () => {
    expect(weekStartOf(new Date("2026-12-17T12:00:00Z"))).toBe("2026-12-14"); // Thursday → Monday
    expect(weekStartOf(new Date("2026-12-14T00:00:00Z"))).toBe("2026-12-14");
  });

  it("prefers the workspace status category over the legacy key map", () => {
    const byKey = new Map<string, "todo" | "doing" | "done">([["in_progress", "todo"]]);
    expect(categoryForKey("in_progress", undefined, byKey)).toBe("todo");
    expect(categoryForKey("in_progress", "done", byKey)).toBe("done"); // payload wins
    expect(categoryForKey("done", undefined, new Map())).toBe("done"); // legacy fallback
    expect(categoryForKey(undefined, undefined, byKey)).toBe("todo");
  });

  it("ignores status events without a destination instead of closing the open segment", () => {
    const segments = buildTimeline({
      createdAt: new Date("2026-01-01T00:00:00Z"),
      currentKey: "todo",
      currentCategory: "todo",
      categoryByKey: new Map(),
      events: [{ at: new Date("2026-01-05T00:00:00Z") }],
    });
    expect(segments).toHaveLength(1);
    expect(segments[0].to).toBeNull();
  });
});

describe("getAnalytics", () => {
  it("groups aging work by status with stale highlighting", async () => {
    const env = await setup();
    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    const doing = data.aging.find((group) => group.statusKey === "in_progress");
    expect(doing?.items.map((item) => item.key)).toEqual([`ENG-${env.b.number}`]);
    expect(doing?.items[0].ageDays).toBeGreaterThan(24);
    expect(doing?.items[0].stale).toBe(true);
    const todo = data.aging.find((group) => group.statusKey === "todo");
    expect(todo?.items.map((item) => item.key)).toEqual([`ENG-${env.c.number}`]);
    expect(todo?.items[0].stale).toBe(false);
  });

  it("sorts aging by historical age but only flags a stale current run", async () => {
    const env = await setup();
    // Reopened: started 30d ago, finished 20d ago, back in progress 2d ago.
    const reopened = await createTicket({ projectId: env.project.id, reporterId: env.owner.id, status: "in_progress" });
    await backdateTicket(reopened.id, daysAgo(40));
    await statusEvent(reopened.id, env.member.id, daysAgo(30), "todo", "in_progress", "todo", "doing");
    await statusEvent(reopened.id, env.member.id, daysAgo(20), "in_progress", "done", "doing", "done");
    await statusEvent(reopened.id, env.member.id, daysAgo(2), "done", "in_progress", "done", "doing");

    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    const doing = data.aging.find((group) => group.statusKey === "in_progress");
    const item = doing?.items.find((candidate) => candidate.key === `ENG-${reopened.number}`);
    expect(item?.ageDays).toBeGreaterThan(29);
    expect(item?.currentDays).toBeLessThan(3);
    expect(item?.stale).toBe(false);
    // Never reopened: still stale.
    const untouched = doing?.items.find((candidate) => candidate.key === `ENG-${env.b.number}`);
    expect(untouched?.stale).toBe(true);
  });

  it("falls back to resolved_at for finished tickets without status history", async () => {
    const env = await setup();
    const finished = await createTicket({ projectId: env.project.id, reporterId: env.owner.id, status: "done" });
    await backdateTicket(finished.id, daysAgo(12), daysAgo(3)); // created 12d ago, done stint started 3d ago

    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    expect(data.cycleLead.partialHistory).toBe(1);
    // A (16d) and D (14d) from events, the fallback ticket at 9d → median 14.
    expect(data.cycleLead.leadMedian).toBe(14);
    expect(data.cycleLead.leadP85).toBeGreaterThanOrEqual(14);
  });

  it("computes cycle/lead medians and percentiles from first entries", async () => {
    const env = await setup();
    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    expect(data.cycleLead.count).toBe(2);
    expect(data.cycleLead.doneWithoutDoing).toBe(1);
    expect(data.cycleLead.cycleMedian).toBe(6);
    expect(data.cycleLead.leadMedian).toBe(15); // (16 + 14) / 2
    expect(data.cycleLead.points).toEqual([{ key: `ENG-${env.a.number}`, leadDays: 16, cycleDays: 6 }]);
  });

  it("buckets throughput and created-vs-resolved with a running open total", async () => {
    const env = await setup();
    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    const aWeek = weekStartOf(daysAgo(4));
    const aPoint = data.throughput.points.find((point) => point.week === aWeek);
    expect(aPoint?.total).toBe(1);
    expect(aPoint?.byType.task).toBe(1);
    const last = data.createdResolved.at(-1);
    expect(last?.open).toBe(2); // B and C remain open
    const createdTotal = data.createdResolved.reduce((sum, point) => sum + point.created, 0);
    expect(createdTotal).toBe(4);
  });

  it("sums and medians time in status inside the window", async () => {
    const env = await setup();
    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    const doing = data.timeInStatus.find((row) => row.statusKey === "in_progress");
    expect(doing?.tickets).toBe(2);
    expect(doing?.medianDays).toBeGreaterThan(15); // A: 6d, B: ~25.5d in window → median ≈15.8
    expect(doing?.medianDays).toBeLessThan(17);
    expect(data.longestWaits[0].key).toBe(`ENG-${env.b.number}`);
  });

  it("rolls up workload with overdue and unassigned last", async () => {
    const env = await setup();
    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    const member = data.workload.find((row) => row.userId === env.member.id);
    expect(member).toMatchObject({ open: 1, points: 3, overdue: 1, dueSoon: 0 });
    expect(data.workload.at(-1)?.userId).toBeNull();
    expect(data.workload.at(-1)?.open).toBe(1);
  });

  it("derives sprint commitment from history rows", async () => {
    const env = await setup();
    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    expect(data.sprintCommitment).toHaveLength(1);
    expect(data.sprintCommitment[0]).toMatchObject({
      projectKey: "ENG",
      planned: 2,
      added: 1,
      removed: 1,
      completed: 1,
      carriedOver: 1,
      plannedPoints: 7,
      completedPoints: 5,
    });
  });

  it("separates estimate/logged missing values and aggregates by type", async () => {
    const env = await setup();
    const data = await getAnalytics(env.memberCtx, env.workspace.id, env.filters);
    expect(data.estimateVariance.missingEstimate.map((row) => row.key)).toEqual([`ENG-${env.c.number}`]);
    expect(new Set(data.estimateVariance.missingLog.map((row) => row.key))).toEqual(
      new Set([`ENG-${env.d.number}`, `ENG-${env.b.number}`]),
    );
    const task = data.estimateVariance.byType.find((row) => row.typeKey === "task");
    expect(task?.withBoth).toBe(1);
    expect(task?.avgLoggedHours).toBe(3); // (5 + 1) / 2 tickets with logs
  });

  it("applies type and assignee filters", async () => {
    const env = await setup();
    const byType = await getAnalytics(env.memberCtx, env.workspace.id, { ...env.filters, typeKey: "bug" });
    expect(byType.filters.totalTickets).toBe(0);
    const byOwner = await getAnalytics(env.memberCtx, env.workspace.id, { ...env.filters, assigneeId: env.owner.id });
    expect(byOwner.filters.totalTickets).toBe(1);
    expect(byOwner.cycleLead.count).toBe(1);
  });

  it("rejects callers outside the workspace", async () => {
    const env = await setup();
    await expect(getAnalytics(env.outsiderCtx, env.workspace.id, env.filters)).rejects.toThrow();
  });
});
