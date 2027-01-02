import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { workPlanItems, workSessions } from "@/db/schema/day-plan";
import { dailyReport, listDay, rangeReport } from "@/lib/day-plan/reports";
import {
  addItem,
  addTextItem,
  deleteSession,
  editSession,
  endSession,
  moveItem,
  removeItem,
  setItemHidden,
  startForSource,
  startSession,
  updateItem,
} from "@/lib/day-plan/service";
import { NotFoundError } from "@/lib/errors";
import { createMeeting } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { now, setNow } from "@/lib/time";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const DAY = "2026-12-22";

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
    otherWorkspace,
    project,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    outsiderCtx: ctx(outsider, "owner", otherWorkspace.id),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

afterEach(() => setNow(null));

describe("plan items", () => {
  it("adds a source, lists it with its title, and adding it again returns the same item", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, title: "Fix the login loop" });
    const first = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    const again = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    expect(again.id).toBe(first.id);
    expect(first.source?.target).toContain("Fix the login loop");

    const day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items.map((item) => item.id)).toEqual([first.id]);
    expect(day.items[0]?.source?.href).toMatch(/\/tickets\/ENG-\d+$/);
  });

  it("refuses a source that does not exist or cannot be read", async () => {
    const s = await setup();
    await expect(
      addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("orders by rank, moves items, edits notes/status, and removes", async () => {
    const s = await setup();
    const ticketA = await createTicket({ projectId: s.project.id, title: "A" });
    const ticketB = await createTicket({ projectId: s.project.id, title: "B" });
    const a = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticketA.id });
    const b = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticketB.id });

    let day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items.map((item) => item.id)).toEqual([a.id, b.id]);

    await moveItem(s.ownerCtx, s.workspace.id, b.id, { afterId: null, beforeId: a.id });
    day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items.map((item) => item.id)).toEqual([b.id, a.id]);

    await updateItem(s.ownerCtx, s.workspace.id, a.id, { note: "waiting on review", status: "done" });
    day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items.find((item) => item.id === a.id)).toMatchObject({ note: "waiting on review", status: "done" });

    await removeItem(s.ownerCtx, s.workspace.id, b.id);
    day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items.map((item) => item.id)).toEqual([a.id]);
  });

  it("hides an item from others but never from its owner", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, title: "Private work" });
    const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    await setItemHidden(s.ownerCtx, s.workspace.id, item.id, true);

    const own = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(own.items).toHaveLength(1);
    expect(own.items[0]?.hidden).toBe(true);

    // Day reads are the caller's own: the member's day never contains the owner's item.
    const seen = await listDay(s.memberCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(seen.items).toHaveLength(0);
  });

  it("keeps other workspaces out", async () => {
    const s = await setup();
    await expect(listDay(s.outsiderCtx, s.workspace.id, { day: DAY, timeZone: "UTC" })).rejects.toThrow();
  });
});

describe("sessions", () => {
  it("start is idempotent per item, end stamps the time, and several items may run at once", async () => {
    const s = await setup();
    const a = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });
    const b = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });

    setNow(new Date("2026-12-22T09:00:00Z"));
    const first = await startSession(s.ownerCtx, s.workspace.id, a.id);
    const second = await startSession(s.ownerCtx, s.workspace.id, a.id);
    expect(second.id).toBe(first.id);
    const other = await startSession(s.ownerCtx, s.workspace.id, b.id);
    expect(other.id).not.toBe(first.id);

    setNow(new Date("2026-12-22T10:30:00Z"));
    const ended = await endSession(s.ownerCtx, s.workspace.id, first.id);
    expect(ended.endedAt).not.toBeNull();
    expect(ended.startedAt).toBe("2026-12-22T09:00:00.000Z");
    expect(ended.endedAt).toBe("2026-12-22T10:30:00.000Z");
    expect(ended.flagged).toBe(false);
    expect(ended).not.toHaveProperty("seconds");

    const day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    // Both sessions ran 90 minutes (the second one is still running at this frozen time).
    expect(day.items).toHaveLength(2);
    expect(day).not.toHaveProperty("totals");
  });

  it("caps a forgotten timer at 12 hours and flags it", async () => {
    const s = await setup();
    const item = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });
    setNow(new Date("2026-12-22T06:00:00Z"));
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    // The timer was left running since the evening before.
    await editSession(s.ownerCtx, s.workspace.id, session.id, { startedAt: new Date("2026-12-21T17:00:00Z") });
    setNow(new Date("2026-12-22T10:00:00Z"));
    const ended = await endSession(s.ownerCtx, s.workspace.id, session.id);
    expect(ended.endedAt).toBe("2026-12-22T05:00:00.000Z");
    expect(ended.flagged).toBe(true);
    // Correcting it is possible.
    const fixed = await editSession(s.ownerCtx, s.workspace.id, session.id, { endedAt: new Date("2026-12-21T18:00:00Z") });
    expect(fixed.endedAt).toBe("2026-12-21T18:00:00.000Z");
    expect(fixed.flagged).toBe(false);
  });

  it("splits a session across midnight when counting a day", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id });
    const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    await editSession(s.ownerCtx, s.workspace.id, session.id, {
      startedAt: new Date("2026-12-21T23:00:00Z"),
      endedAt: new Date("2026-12-22T01:00:00Z"),
    });
    // The item is planned for DAY, so its day view counts only the part after
    // midnight; the range history lists it on both sides of the split.
    const dayTwo = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(dayTwo.items[0]?.sessions).toMatchObject([{ startedAt: "2026-12-21T23:00:00.000Z", endedAt: "2026-12-22T01:00:00.000Z" }]);
    const range = await rangeReport(s.ownerCtx, s.workspace.id, { from: "2026-12-21", to: "2026-12-22", timeZone: "UTC" });
    expect(range.days.map((entry) => entry.day)).toEqual(["2026-12-21", "2026-12-22"]);
    expect(range.days.flatMap((entry) => entry.items.map((item) => item.sourceId))).toEqual([ticket.id, ticket.id]);
  });

  it("deletes a session", async () => {
    const s = await setup();
    const item = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    await deleteSession(s.ownerCtx, s.workspace.id, session.id);
    const day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items[0]?.sessions).toHaveLength(0);
  });

  it("shows half-hour slots while the stored times stay exact, and saves only the changed field", async () => {
    const s = await setup();
    const item = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });
    setNow(new Date(`${DAY}T12:00:00Z`));
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    await editSession(s.ownerCtx, s.workspace.id, session.id, {
      startedAt: new Date(`${DAY}T09:17:00Z`),
      endedAt: new Date(`${DAY}T09:43:00Z`),
    });

    const day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items[0]?.sessions).toMatchObject([{ startedAt: `${DAY}T09:00:00.000Z`, endedAt: `${DAY}T10:00:00.000Z` }]);
    const [stored] = await db.select().from(workSessions).where(eq(workSessions.id, session.id));
    expect(stored?.startedAt.toISOString()).toBe(`${DAY}T09:17:00.000Z`);
    expect(stored?.endedAt?.toISOString()).toBe(`${DAY}T09:43:00.000Z`);

    // Changing only the start leaves the exact stored end untouched.
    await editSession(s.ownerCtx, s.workspace.id, session.id, { startedAt: new Date(`${DAY}T08:47:00Z`) });
    const [after] = await db.select().from(workSessions).where(eq(workSessions.id, session.id));
    expect(after?.startedAt.toISOString()).toBe(`${DAY}T08:47:00.000Z`);
    expect(after?.endedAt?.toISOString()).toBe(`${DAY}T09:43:00.000Z`);
  });

  it("starts from a source, creating the day's item when there is none", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id });
    const started = await startForSource(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    const again = await startForSource(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    expect(again.itemId).toBe(started.itemId);
    expect(again.session.id).toBe(started.session.id);
    const rows = await db.select().from(workPlanItems).where(eq(workPlanItems.id, started.itemId));
    expect(rows).toHaveLength(1);
  });
});

describe("planned times", () => {
  it("sets a planned time snapped to half hours, patches one end, and clears it", async () => {
    const s = await setup();
    const item = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });
    const set = await updateItem(s.ownerCtx, s.workspace.id, item.id, {
      plannedStartsAt: new Date(`${DAY}T09:17:00Z`),
      plannedEndedAt: new Date(`${DAY}T09:43:00Z`),
    });
    expect(set.plannedStartsAt).toBe(`${DAY}T09:00:00.000Z`);
    expect(set.plannedEndedAt).toBe(`${DAY}T10:00:00.000Z`);

    let day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items[0]).toMatchObject({ plannedStartsAt: `${DAY}T09:00:00.000Z`, plannedEndedAt: `${DAY}T10:00:00.000Z` });

    // Patching only the end keeps the stored start.
    const patched = await updateItem(s.ownerCtx, s.workspace.id, item.id, { plannedEndedAt: new Date(`${DAY}T11:00:00Z`) });
    expect(patched.plannedStartsAt).toBe(`${DAY}T09:00:00.000Z`);
    expect(patched.plannedEndedAt).toBe(`${DAY}T11:00:00.000Z`);

    const cleared = await updateItem(s.ownerCtx, s.workspace.id, item.id, { plannedStartsAt: null, plannedEndedAt: null });
    expect(cleared).toMatchObject({ plannedStartsAt: null, plannedEndedAt: null });
    day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items[0]?.plannedStartsAt).toBeNull();
  });

  it("refuses a half-set or backwards planned time", async () => {
    const s = await setup();
    const item = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });
    await expect(updateItem(s.ownerCtx, s.workspace.id, item.id, { plannedStartsAt: new Date(`${DAY}T09:00:00Z`) })).rejects.toThrow();
    await expect(
      updateItem(s.ownerCtx, s.workspace.id, item.id, {
        plannedStartsAt: new Date(`${DAY}T10:00:00Z`),
        plannedEndedAt: new Date(`${DAY}T09:00:00Z`),
      }),
    ).rejects.toThrow();
    await updateItem(s.ownerCtx, s.workspace.id, item.id, {
      plannedStartsAt: new Date(`${DAY}T09:00:00Z`),
      plannedEndedAt: new Date(`${DAY}T10:00:00Z`),
    });
    await expect(updateItem(s.ownerCtx, s.workspace.id, item.id, { plannedStartsAt: new Date(`${DAY}T10:30:00Z`) })).rejects.toThrow();
  });
});

describe("plain-text items and blockers", () => {
  it("adds a plain-text item that lists, times and repeats as its own row", async () => {
    const s = await setup();
    const first = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "  support rotation  " });
    expect(first.sourceType).toBe("text");
    expect(first.source?.target).toBe("support rotation");
    expect(first.plainText).toBe("support rotation");
    const again = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "support rotation" });
    expect(again.id).not.toBe(first.id);

    const day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items.map((item) => item.id)).toEqual([first.id, again.id]);
    expect(day.items[0]?.source?.href).toBe("");

    await expect(addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "   " })).rejects.toThrow();
    await expect(addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "x".repeat(201) })).rejects.toThrow();
  });

  it("sets and clears a team-visible blocker with a short reason", async () => {
    const s = await setup();
    const item = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "support rotation" });
    const set = await updateItem(s.ownerCtx, s.workspace.id, item.id, { blocked: true, blockerReason: "  Waiting on access  " });
    expect(set).toMatchObject({ blocked: true, blockerReason: "Waiting on access" });

    let day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items[0]).toMatchObject({ blocked: true, blockerReason: "Waiting on access" });

    await expect(updateItem(s.ownerCtx, s.workspace.id, item.id, { blocked: true, blockerReason: " " })).rejects.toThrow();
    await expect(updateItem(s.ownerCtx, s.workspace.id, item.id, { blocked: true, blockerReason: "x".repeat(201) })).rejects.toThrow();

    const cleared = await updateItem(s.ownerCtx, s.workspace.id, item.id, { blocked: false });
    expect(cleared).toMatchObject({ blocked: false, blockerReason: null });
    day = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(day.items[0]).toMatchObject({ blocked: false, blockerReason: null });
  });
});

describe("reports", () => {
  it("reports the day with carryover from yesterday", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, title: "Carried" });
    await addItem(s.ownerCtx, s.workspace.id, { day: "2026-12-21", sourceType: "ticket", sourceId: ticket.id });
    const report = await dailyReport(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(report.carryover.map((entry) => entry.sourceId)).toEqual([ticket.id]);
    expect(report.carryoverFrom).toBe("2026-12-21");
  });

  it("groups a range by day for its owner only, hidden items included in their own history", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id });
    const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    await editSession(s.ownerCtx, s.workspace.id, session.id, {
      startedAt: new Date("2026-12-21T22:00:00Z"),
      endedAt: new Date("2026-12-22T02:00:00Z"),
    });

    const own = await rangeReport(s.ownerCtx, s.workspace.id, { from: "2026-12-21", to: "2026-12-22", timeZone: "UTC" });
    expect(own.days.map((entry) => entry.day)).toEqual(["2026-12-21", "2026-12-22"]);
    expect(own.days.flatMap((entry) => entry.items)).toHaveLength(2);
    expect(JSON.stringify(own)).not.toContain("seconds");

    await setItemHidden(s.ownerCtx, s.workspace.id, item.id, true);
    // The owner's own history still lists it; another member's range is only their own (empty here).
    expect((await rangeReport(s.ownerCtx, s.workspace.id, { from: "2026-12-21", to: "2026-12-22", timeZone: "UTC" })).days).toHaveLength(2);
    expect((await rangeReport(s.memberCtx, s.workspace.id, { from: "2026-12-21", to: "2026-12-22", timeZone: "UTC" })).days).toEqual([]);
  });

  it("counts invited meetings on the day and marks past ones done", async () => {
    const s = await setup();
    await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    setNow(new Date(`${DAY}T00:00:00Z`));
    await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "Daily sync",
      meetingDate: DAY,
      startsAt: `${DAY}T09:00:00Z`,
      durationMinutes: 45,
      attendeeIds: [s.owner.id],
    });
    const morning = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(morning.meetings).toHaveLength(1);
    // The 45-minute meeting shows as its half-hour slot, with no duration reported.
    expect(morning.meetings[0]).toMatchObject({ startsAt: `${DAY}T09:00:00.000Z`, endsAt: `${DAY}T10:00:00.000Z`, done: false });
    expect(morning.meetings[0]).not.toHaveProperty("seconds");

    setNow(new Date(`${DAY}T12:00:00Z`));
    const noon = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(noon.meetings[0]?.done).toBe(true);
  });
});

describe("database rules", () => {
  it("allows only one running session per item", async () => {
    const s = await setup();
    const item = await addItem(s.ownerCtx, s.workspace.id, {
      day: DAY,
      sourceType: "ticket",
      sourceId: (await createTicket({ projectId: s.project.id })).id,
    });
    const row = { workspaceId: s.workspace.id, userId: s.owner.id, planItemId: item.id, startedAt: now() };
    await db.insert(workSessions).values(row);
    await expect(db.insert(workSessions).values(row)).rejects.toThrow();
  });

  it("enforces the planned range in the database", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id });
    const base = {
      workspaceId: s.workspace.id,
      userId: s.owner.id,
      day: DAY,
      sourceType: "ticket" as const,
      sourceId: ticket.id,
      rank: "a0",
    };
    await expect(db.insert(workPlanItems).values({ ...base, plannedStartAt: new Date(`${DAY}T09:00:00Z`) })).rejects.toThrow();
    await expect(
      db
        .insert(workPlanItems)
        .values({ ...base, plannedStartAt: new Date(`${DAY}T10:00:00Z`), plannedEndAt: new Date(`${DAY}T09:00:00Z`) }),
    ).rejects.toThrow();
    await db
      .insert(workPlanItems)
      .values({ ...base, plannedStartAt: new Date(`${DAY}T09:00:00Z`), plannedEndAt: new Date(`${DAY}T10:00:00Z`) });
  });

  it("enforces the plain-text pair and blocker reason in the database", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id });
    const base = { workspaceId: s.workspace.id, userId: s.owner.id, day: DAY, rank: "a0" };
    // A text item needs its text; a linked item must not carry one.
    await expect(db.insert(workPlanItems).values({ ...base, sourceType: "text", sourceId: ticket.id })).rejects.toThrow();
    await expect(
      db.insert(workPlanItems).values({ ...base, sourceType: "ticket", sourceId: ticket.id, planText: "sneaky" }),
    ).rejects.toThrow();
    // A blocker needs its reason; an unblocked item must not keep one.
    await expect(db.insert(workPlanItems).values({ ...base, sourceType: "ticket", sourceId: ticket.id, blocked: true })).rejects.toThrow();
    await expect(
      db.insert(workPlanItems).values({ ...base, sourceType: "ticket", sourceId: ticket.id, blockedReason: "waiting" }),
    ).rejects.toThrow();
    await db
      .insert(workPlanItems)
      .values({ ...base, sourceType: "text", sourceId: ticket.id, planText: "support rotation", blocked: true, blockedReason: "waiting" });
  });

  it("allows one plan item per person, day and source", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id });
    await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    await expect(
      db
        .insert(workPlanItems)
        .values({ workspaceId: s.workspace.id, userId: s.owner.id, day: DAY, sourceType: "ticket", sourceId: ticket.id, rank: "a0" }),
    ).rejects.toThrow();
  });
});
