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
import { MAX_SESSION_SECONDS } from "@/lib/day-plan/shared";
import { fromZonedInput, toZonedInput } from "@/lib/day-plan/time";
import { NotFoundError, ValidationError } from "@/lib/errors";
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
    expect(day.items).toMatchObject([{ id: item.id, carried: true, seconds: 3600 }]);
    expect(day.totals.spanSeconds).toBe(3600);

    const source = { sourceType: "ticket", sourceId: ticket.id };
    expect((await runningForSource(s.ownerCtx, s.workspace.id, source))?.session.id).toBe(session.id);
    const again = await startForSource(s.ownerCtx, s.workspace.id, { day: NEXT, ...source });
    expect(again.session.id).toBe(session.id);
  });
});

describe("the 12-hour cap", () => {
  it("applies to a timer still running, in day and range totals", async () => {
    const s = await setup();
    const { item } = await planned(s, "Forgotten");
    at(`${DAY}T00:00:00Z`);
    await startSession(s.ownerCtx, s.workspace.id, item.id);
    at(`${NEXT}T06:00:00Z`);

    const first = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(first.totals.itemSeconds).toBe(MAX_SESSION_SECONDS);
    expect(first.totals.spanSeconds).toBe(MAX_SESSION_SECONDS);
    const second = await listDay(s.ownerCtx, s.workspace.id, { day: NEXT, ...utc });
    expect(second.items).toHaveLength(0);
    const range = await rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: NEXT, ...utc });
    expect(range.person.itemSeconds).toBe(MAX_SESSION_SECONDS);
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
  it("shows titles from restricted projects, and never hidden carryover", async () => {
    const s = await setup();
    await planned(s, "Restricted title");
    await planned(s, "Secret", DAY, true);
    // The viewer has no access to the project; the owner does.
    const viewer: Ctx = { ...s.memberCtx, restrictedProjects: new Set([s.project.id]) };
    const seen = await dailyReport(viewer, s.workspace.id, { day: DAY, userId: s.owner.id, ...utc });
    expect(seen.items.map((item) => item.source?.target)).toEqual([expect.stringContaining("Restricted title")]);

    const next = await dailyReport(viewer, s.workspace.id, { day: NEXT, userId: s.owner.id, ...utc });
    expect(next.carryover).toEqual([]);
  });

  it("refuses a person outside the workspace", async () => {
    const s = await setup();
    await expect(rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: DAY, userId: s.outsider.id, ...utc })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("hides an item that was already planned when asked to add it hidden", async () => {
    const s = await setup();
    const { ticket } = await planned(s, "Later hidden");
    const again = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id, hidden: true });
    expect(again.hidden).toBe(true);
  });

  it("leaves a hidden meeting out of their view and totals", async () => {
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
    expect(tokyo.meetings).toMatchObject([{ seconds: 1800, hidden: false }]);

    const meetingId = tokyo.meetings[0]?.id ?? "";
    await setMeetingHidden(s.ownerCtx, s.workspace.id, { meetingId, day: DAY, hidden: true });
    const own = await listDay(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(own.items).toHaveLength(0);
    expect(own.meetings).toMatchObject([{ hidden: true }]);
    const other = await listDay(s.memberCtx, s.workspace.id, { day: DAY, userId: s.owner.id, ...utc });
    expect(other.meetings).toEqual([]);
    const range = await rangeReport(s.memberCtx, s.workspace.id, { from: DAY, to: DAY, userId: s.owner.id, ...utc });
    expect(range.person.meetingSeconds).toBe(0);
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
