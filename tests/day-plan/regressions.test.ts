import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailyReport, listDay } from "@/lib/day-plan/reports";
import { addItem, addTextItem, carryOver, setMeetingHidden, startSession, updateItem } from "@/lib/day-plan/service";
import { teamDay } from "@/lib/day-plan/team";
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
  const owner = await createUser({ name: "Ana Owner" });
  const member = await createUser({ name: "Ben Member" });
  const outsider = await createUser({ name: "Cara Outsider" });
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
    workspace,
    otherWorkspace,
    project,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    outsiderCtx: ctx(outsider, "owner", otherWorkspace.id),
  };
}

const NEXT = "2026-12-23";
const at = (day: string, time: string) => new Date(`${day}T${time}:00Z`);
const utc = { timeZone: "UTC" };

beforeEach(async () => {
  await resetTestDb();
});

afterEach(() => setNow(null));

describe("carry over", () => {
  it("copies plain-text items and keeps blockers", async () => {
    const s = await setup();
    const text = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "Support rotation" });
    await updateItem(s.ownerCtx, s.workspace.id, text.id, { blocked: true, blockerReason: "Waiting on access" });
    const ticket = await createTicket({ projectId: s.project.id, title: "Blocked ticket" });
    const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    await updateItem(s.ownerCtx, s.workspace.id, item.id, { blocked: true, blockerReason: "Needs review" });

    await expect(carryOver(s.ownerCtx, s.workspace.id, { fromDay: DAY, toDay: NEXT })).resolves.toEqual({ moved: 2, skipped: 0 });
    await carryOver(s.ownerCtx, s.workspace.id, { fromDay: DAY, toDay: NEXT });

    const view = await dailyReport(s.ownerCtx, s.workspace.id, { day: NEXT, ...utc });
    expect(view.items.map((entry) => [entry.source?.target.replace(/^ENG-\d+ · /, ""), entry.blockerReason])).toEqual([
      ["Support rotation", "Waiting on access"],
      ["Blocked ticket", "Needs review"],
    ]);
    expect(view.carryover).toEqual([]);
  });

  it("is not taken from a day that only holds a hidden-meeting marker", async () => {
    const s = await setup();
    await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "Friday work" });
    await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    const meeting = await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "Weekend call",
      meetingDate: NEXT,
      attendeeIds: [s.owner.id],
    });
    await setMeetingHidden(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, day: NEXT, hidden: true });
    const view = await dailyReport(s.ownerCtx, s.workspace.id, { day: "2026-12-24", ...utc });
    expect(view.carryoverFrom).toBe(DAY);
    expect(view.carryover).toHaveLength(1);
  });
});

describe("day view", () => {
  it("does not mark an item planned onto another date as carried over", async () => {
    const s = await setup();
    const item = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "Release" });
    await updateItem(s.ownerCtx, s.workspace.id, item.id, {
      plannedStartsAt: at(NEXT, "09:00"),
      plannedEndedAt: at(NEXT, "10:00"),
    });
    const view = await listDay(s.ownerCtx, s.workspace.id, { day: NEXT, ...utc });
    expect(view.items[0]).toMatchObject({ id: item.id, carried: false });
  });

  it("keeps a forgotten running timer reachable today, for its owner only", async () => {
    const s = await setup();
    setNow(at(DAY, "08:00"));
    const item = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "Left running" });
    await startSession(s.ownerCtx, s.workspace.id, item.id);
    setNow(at("2026-12-24", "09:00"));
    const view = await listDay(s.ownerCtx, s.workspace.id, { day: "2026-12-24", ...utc });
    expect(view.items[0]?.sessions[0]).toMatchObject({ endedAt: null, flagged: true });
    const team = await teamDay(s.memberCtx, s.workspace.id, { day: "2026-12-24", ...utc });
    expect(team.rows.flatMap((row) => row.plan)).toEqual([]);
  });
});

describe("team view phases", () => {
  it("never shows Now or Next on a past day", async () => {
    const s = await setup();
    setNow(at(DAY, "08:00"));
    const running = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "Running" });
    await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "Untouched" });
    await startSession(s.ownerCtx, s.workspace.id, running.id);
    setNow(at(NEXT, "09:00"));
    const team = await teamDay(s.ownerCtx, s.workspace.id, { day: DAY, ...utc });
    expect(team.rows[0]?.plan.map((entry) => entry.phase)).toEqual(["unfinished", "unfinished"]);
  });

  it("lists meetings by phase, leaving hidden ones out", async () => {
    const s = await setup();
    await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "Plan" });
    const make = (title: string, time: string) =>
      createMeeting(s.ownerCtx, s.workspace.id, {
        spaceKey: "DOCS",
        title,
        meetingDate: DAY,
        startsAt: `${DAY}T${time}:00Z`,
        durationMinutes: 60,
        attendeeIds: [s.owner.id],
      });
    await make("Earlier", "08:00");
    await make("Current", "11:00");
    await make("Later", "15:00");
    const secret = await make("Secret", "11:00");
    await setMeetingHidden(s.ownerCtx, s.workspace.id, { meetingId: secret.id, day: DAY, hidden: true });
    setNow(at(DAY, "11:30"));
    const team = await teamDay(s.memberCtx, s.workspace.id, { day: DAY, ...utc });
    const meetings = team.rows[0]?.plan.filter((entry) => entry.meeting);
    expect(meetings?.map((entry) => [entry.label, entry.phase])).toEqual([
      ["Current", "now"],
      ["Later", "next"],
      ["Earlier", "done"],
    ]);
  });
});
