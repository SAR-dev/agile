import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rangeCsv } from "@/components/day-plan/day-plan-range";
import { dailyReport, rangeReport } from "@/lib/day-plan/reports";
import { addItem, endSession, startSession } from "@/lib/day-plan/service";
import type { RangeReport } from "@/lib/day-plan/types";
import { NotFoundError } from "@/lib/errors";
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
vi.mock("@/app/actions/day-plan", () => ({ dayPlanRangeReportAction: vi.fn() }));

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
}

beforeEach(async () => {
  await resetTestDb();
});

afterEach(() => setNow(null));

describe("range report", () => {
  it("matches the sum of the daily reports", async () => {
    const s = await setup();
    await work(s, DAY, "09:00", "10:00");
    await work(s, NEXT, "09:00", "11:00");

    const range = await rangeReport(s.ownerCtx, s.workspace.id, { from: DAY, to: NEXT, ...utc });
    const days = await Promise.all([DAY, NEXT].map((day) => dailyReport(s.ownerCtx, s.workspace.id, { day, ...utc })));
    for (const key of ["itemSeconds", "meetingSeconds", "spanSeconds"] as const) {
      expect(range.person[key]).toBe(days.reduce((sum, day) => sum + day.totals[key], 0));
    }
    expect(range.items.map((item) => item.seconds)).toEqual([7200, 3600]);
  });

  it("leaves hidden work out of another member's report", async () => {
    const s = await setup();
    await work(s, DAY, "09:00", "10:00");
    await work(s, DAY, "11:00", "12:00", true);

    const seen = await rangeReport(s.memberCtx, s.workspace.id, { from: DAY, to: DAY, userId: s.owner.id, ...utc });
    expect(seen.person.itemSeconds).toBe(3600);
    expect(seen.items).toHaveLength(1);
  });

  it("is not readable for a member who never used Day plan, meetings included", async () => {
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
    const input = { from: DAY, to: DAY, userId: s.owner.id, ...utc };

    await expect(rangeReport(s.memberCtx, s.workspace.id, input)).rejects.toThrow(NotFoundError);
    // Their own report still works.
    expect((await rangeReport(s.ownerCtx, s.workspace.id, input)).person.meetingSeconds).toBe(1800);
  });
});

describe("rangeCsv", () => {
  it("neutralises formulas in names and titles", () => {
    const report: RangeReport = {
      from: DAY,
      to: NEXT,
      userId: "u1",
      timeZone: "UTC",
      person: { userId: "u1", name: "=cmd", itemSeconds: 60, meetingSeconds: 0, spanSeconds: 60 },
      items: [{ sourceType: "page", sourceId: "p1", source: { id: "p1", target: "+SUM(A1), 会議", href: "/x" }, seconds: 60 }],
    };
    const csv = rangeCsv(report);
    expect(csv).toContain("person,'=cmd");
    expect(csv).toContain(`page,"'+SUM(A1), 会議",60`);
  });
});
