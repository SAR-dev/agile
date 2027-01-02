import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailyReport, listDay, rangeReport } from "@/lib/day-plan/reports";
import {
  addItem,
  carryOver,
  editSession,
  moveItem,
  runningForSource,
  setMeetingHidden,
  startForSource,
  startSession,
} from "@/lib/day-plan/service";
import { fromZonedInput, toZonedInput } from "@/lib/day-plan/time";
import { ValidationError } from "@/lib/errors";
import { createMeeting } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { setNow } from "@/lib/time";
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

const NEXT = "2026-12-23";
const at = (value: string) => setNow(new Date(value));
const utc = { timeZone: "UTC" };

async function planned(s: Awaited<ReturnType<typeof setup>>, title: string, day = DAY, hidden = false) {
  const ticket = await createTicket({ projectId: s.project.id, title });
  const item = await addItem(s.ownerCtx, s.workspace.id, { day, sourceType: "ticket", sourceId: ticket.id, hidden });
  return { ticket, item };
}

describe("a timer that runs past midnight", () => {
  it("shows on the next day, and is the same timer from the ticket", async () => {
    const s = await setup();
    const { ticket, item } = await planned(s, "Night shift");
    at(`${DAY}T23:00:00Z`);
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    at(`${NEXT}T01:00:00Z`);

    const day = await listDay(s.ownerCtx, s.workspace.id, { day: NEXT, ...utc });
    expect(day.items).toMatchObject([
      { id: item.id, carried: true, sessions: [{ startedAt: `${DAY}T23:00:00.000Z`, endedAt: null, flagged: false }] },
    ]);

    const source = { sourceType: "ticket", sourceId: ticket.id };
    expect((await runningForSource(s.ownerCtx, s.workspace.id, source))?.session.id).toBe(session.id);
    const again = await startForSource(s.ownerCtx, s.workspace.id, { day: NEXT, ...source });
    expect(again.session.id).toBe(session.id);
  });
});

describe("the 12-hour cap", () => {
  it("applies to a timer still running, in the day and the range history", async () => {
    const s = await setup();
    const { item } = await planned(s, "Forgotten");
    at(`${DAY}T00:00:00Z`);
    await startSession(s.ownerCtx, s.workspace.id, item.id);
    at(`${NEXT}T06:00:00Z`);

    const first = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(first.items[0]?.sessions[0]?.flagged).toBe(true);
    const second = await listDay(s.ownerCtx, s.workspace.id, { day: NEXT, ...utc });
    // Still running, so it stays on today's page where it can be stopped.
    expect(second.items).toHaveLength(1);
    expect(second.items[0]).toMatchObject({ carried: true, sessions: [{ endedAt: null, flagged: true }] });
    // The capped 12 hours end at noon on DAY, so the history touches only that day.
    const range = await rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: NEXT, ...utc });
    expect(range.days.map((entry) => entry.day)).toEqual([DAY]);
  });

  it("refuses hand edits that are too long or in the future", async () => {
    const s = await setup();
    const { item } = await planned(s, "Edit me");
    at(`${DAY}T12:00:00Z`);
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    const edit = (startedAt: string, endedAt: string) =>
      editSession(s.ownerCtx, s.workspace.id, session.id, { startedAt: new Date(startedAt), endedAt: new Date(endedAt) });
    await expect(edit("2026-12-21T00:00:00Z", `${DAY}T01:00:00Z`)).rejects.toBeInstanceOf(ValidationError);
    await expect(edit(`${DAY}T11:00:00Z`, `${DAY}T15:00:00Z`)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("what other members see", () => {
  it("never shows another person's day or carryover: reads are the caller's own", async () => {
    const s = await setup();
    await planned(s, "Restricted title");
    await planned(s, "Secret", DAY, true);
    await planned(s, "Yesterday's unfinished", "2026-12-21");

    // The owner sees their own day, hidden item included, and yesterday's carryover.
    const own = await dailyReport(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(own.items).toHaveLength(2);
    expect(own.carryover.map((entry) => entry.sourceId)).toHaveLength(1);

    // Another member's report is about their own (empty) day; there is no way to ask for the owner's.
    const seen = await dailyReport(s.memberCtx, s.workspace.id, { day: DAY, ...utc });
    expect(seen.items).toEqual([]);
    expect(seen.carryover).toEqual([]);
    expect(JSON.stringify(seen)).not.toContain("Secret");
  });

  it("refuses a caller outside the workspace", async () => {
    const s = await setup();
    await expect(rangeReport(s.outsiderCtx, s.workspace.id, { from: DAY, to: DAY, ...utc })).rejects.toThrow();
  });

  it("hides an item that was already planned when asked to add it hidden", async () => {
    const s = await setup();
    const { ticket } = await planned(s, "Later hidden");
    const again = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id, hidden: true });
    expect(again.hidden).toBe(true);
  });

  it("leaves a hidden meeting out of another member's view", async () => {
    const s = await setup();
    await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    at(`${DAY}T00:00:00Z`);
    await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "1:1",
      meetingDate: DAY,
      startsAt: `${DAY}T20:00:00Z`,
      durationMinutes: 30,
      attendeeIds: [s.owner.id],
    });
    // 20:00 UTC is already the next day in Tokyo.
    const tokyo = await listDay(s.ownerCtx, s.workspace.id, { day: NEXT, timeZone: "Asia/Tokyo" });
    // 20:00Z is 05:00 the next day in Tokyo, already on a half hour there, so the instant is unchanged.
    expect(tokyo.meetings).toMatchObject([{ startsAt: "2026-12-22T20:00:00.000Z", hidden: false }]);

    const meetingId = tokyo.meetings[0]?.id ?? "";
    await setMeetingHidden(s.ownerCtx, s.workspace.id, { meetingId, day: DAY, hidden: true });
    const own = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(own.items).toHaveLength(0);
    expect(own.meetings).toMatchObject([{ hidden: true }]);
    // Another member's own day has no such meeting (they were not invited, and day reads are own-only).
    const other = await listDay(s.memberCtx, s.workspace.id, { day: DAY, ...utc });
    expect(other.meetings).toEqual([]);
  });
});

describe("order and carryover", () => {
  it("moves an item one place, and both neighbours null appends", async () => {
    const s = await setup();
    const a = (await planned(s, "A")).item;
    const b = (await planned(s, "B")).item;
    const c = (await planned(s, "C")).item;
    const order = async () => (await listDay(s.ownerCtx, s.workspace.id, { day: DAY, ...utc })).items.map((item) => item.id);

    await moveItem(s.ownerCtx, s.workspace.id, c.id, { afterId: a.id, beforeId: b.id });
    expect(await order()).toEqual([a.id, c.id, b.id]);
    await moveItem(s.ownerCtx, s.workspace.id, a.id, { afterId: null, beforeId: null });
    expect(await order()).toEqual([c.id, b.id, a.id]);
  });

  it("carries over from the last day that had a plan, not only yesterday", async () => {
    const s = await setup();
    const FRI = "2026-12-18";
    const MON = "2026-12-21";
    const { ticket } = await planned(s, "Friday work", FRI);
    // Nothing planned over the weekend.
    const report = await dailyReport(s.ownerCtx, s.workspace.id, { day: MON, ...utc });
    expect(report.carryoverFrom).toBe(FRI);
    expect(report.carryover.map((entry) => entry.sourceId)).toEqual([ticket.id]);

    // Moving uses that Friday, and the item then reads as rolled over instead of offered again.
    await carryOver(s.ownerCtx, s.workspace.id, { fromDay: FRI, toDay: MON });
    const after = await dailyReport(s.ownerCtx, s.workspace.id, { day: MON, ...utc });
    expect(after.carryover).toEqual([]);
    expect(after.items).toMatchObject([{ rolledOver: true }]);
  });

  it("stops offering items once they are in the day", async () => {
    const s = await setup();
    await planned(s, "Unfinished");
    await carryOver(s.ownerCtx, s.workspace.id, { fromDay: DAY, toDay: NEXT });
    const report = await dailyReport(s.ownerCtx, s.workspace.id, { day: NEXT, ...utc });
    expect(report.carryover).toEqual([]);
    expect(report.items).toMatchObject([{ rolledOver: true }]);
  });
});

it("reads and writes session times on the chosen zone's clock", () => {
  const instant = new Date("2026-12-22T15:30:00Z");
  expect(toZonedInput(instant, "Asia/Tokyo")).toBe("2026-12-23T00:30");
  expect(fromZonedInput("2026-12-23T00:30", "Asia/Tokyo")).toEqual(instant);
});
