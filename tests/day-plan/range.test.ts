import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rangeReport } from "@/lib/day-plan/reports";
import { addItem, editSession, endSession, startSession } from "@/lib/day-plan/service";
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
const NEXT = "2026-12-23";
const utc = { timeZone: "UTC" };
const at = (value: string) => setNow(new Date(value));

async function setup() {
  const owner = await createUser({ name: "Owner One" });
  const member = await createUser({ name: "Member Two" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return { owner, member, workspace, project, ownerCtx: ctx(owner.id, "owner"), memberCtx: ctx(member.id, "member") };
}

async function work(s: Awaited<ReturnType<typeof setup>>, day: string, from: string, to: string, hidden = false) {
  const ticket = await createTicket({ projectId: s.project.id, title: `Work ${day} ${from}` });
  const item = await addItem(s.ownerCtx, s.workspace.id, { day, sourceType: "ticket", sourceId: ticket.id, hidden });
  at(`${day}T${from}:00Z`);
  const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
  at(`${day}T${to}:00Z`);
  await endSession(s.ownerCtx, s.workspace.id, session.id);
  return ticket;
}

beforeEach(async () => {
  await resetTestDb();
});

afterEach(() => setNow(null));

describe("range report", () => {
  it("groups the items worked on by day, without durations", async () => {
    const s = await setup();
    const first = await work(s, DAY, "09:00", "10:00");
    const second = await work(s, NEXT, "09:00", "11:00");
    const again = await work(s, NEXT, "14:00", "15:00");

    const range = await rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: NEXT, ...utc });
    expect(range.days.map((entry) => entry.day)).toEqual([DAY, NEXT]);
    expect(range.days[0]?.items.map((item) => item.sourceId)).toEqual([first.id]);
    expect(range.days[1]?.items.map((item) => item.sourceId)).toEqual([second.id, again.id]);
    expect(range.days[0]?.items[0]?.source?.target).toContain(`Work ${DAY}`);
    // No totals in any form.
    expect(range).not.toHaveProperty("person");
    expect(JSON.stringify(range)).not.toContain("Seconds");
    expect(JSON.stringify(range.days[0]?.items[0])).not.toContain("seconds");
  });

  it("lists a session that crosses midnight on both days, once per day", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, title: "Night work" });
    const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    at(`${DAY}T12:00:00Z`);
    const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
    at(`${NEXT}T12:00:00Z`);
    await editSession(s.ownerCtx, s.workspace.id, session.id, {
      startedAt: new Date(`${DAY}T23:00:00Z`),
      endedAt: new Date(`${NEXT}T01:00:00Z`),
    });

    const range = await rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: NEXT, ...utc });
    expect(range.days.map((entry) => [entry.day, entry.items.map((item) => item.sourceId)])).toEqual([
      [DAY, [ticket.id]],
      [NEXT, [ticket.id]],
    ]);
  });

  it("is the caller's own history: hidden work stays in it, another member's work never appears", async () => {
    const s = await setup();
    await work(s, DAY, "09:00", "10:00");
    await work(s, DAY, "11:00", "12:00", true);

    const own = await rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: DAY, ...utc });
    expect(own.days).toHaveLength(1);
    expect(own.days[0]?.items).toHaveLength(2);

    const other = await rangeReport(s.memberCtx, s.workspace.id, { from: DAY, to: DAY, ...utc });
    expect(other.days).toEqual([]);
    expect(other.userId).toBe(s.member.id);
  });

  it("does not list meetings that were only scheduled, and omits days without work", async () => {
    const s = await setup();
    await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "Private planning",
      meetingDate: DAY,
      startsAt: `${DAY}T13:00:00Z`,
      durationMinutes: 30,
      attendeeIds: [s.owner.id],
    });

    const range = await rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: NEXT, ...utc });
    expect(range.days).toEqual([]);
  });
});
