import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { notificationPrefs, userSettings } from "@/db/schema/identity";
import { notifications, ticketDueAlerts } from "@/db/schema/notifications";
import { projectMembers } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { sha256Hex } from "@/lib/auth/crypto";
import { scanDueAlerts } from "@/lib/feeds/due-alerts";
import { buildFeedEvents, hasFeedToken, resolveFeedUserId, rotateFeedToken } from "@/lib/feeds/service";
import type { Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const TODAY = "2026-12-11";

async function setup() {
  const owner = await createUser({ name: "Ada Owner" });
  const member = await createUser({ name: "Mo Member" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const memberCtx: Ctx = {
    userId: member.id,
    memberships: new Map([[workspace.id, "member"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  return { owner, member, workspace, project, ownerCtx, memberCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("feed tokens", () => {
  it("stores only the hash, rotates by invalidating the old token", async () => {
    const s = await setup();
    expect(await hasFeedToken(s.ownerCtx)).toBe(false);

    const first = await rotateFeedToken(s.ownerCtx);
    expect(first.length).toBeGreaterThan(20);
    const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, s.owner.id));
    expect(row?.feedTokenHash).toBe(sha256Hex(first));
    expect(row?.feedTokenHash).not.toBe(first);
    expect(await hasFeedToken(s.ownerCtx)).toBe(true);
    expect(await resolveFeedUserId(first)).toBe(s.owner.id);
    expect(await resolveFeedUserId("not-a-token")).toBeNull();

    const second = await rotateFeedToken(s.ownerCtx);
    expect(await resolveFeedUserId(first)).toBeNull();
    expect(await resolveFeedUserId(second)).toBe(s.owner.id);

    // Feed tokens expire after 90 days (F12).
    const [settings] = await db.select().from(userSettings).where(eq(userSettings.userId, s.owner.id));
    expect(settings?.feedTokenExpiresAt).not.toBeNull();
    await db
      .update(userSettings)
      .set({ feedTokenExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(userSettings.userId, s.owner.id));
    expect(await resolveFeedUserId(second)).toBeNull();
  });
});

describe("feed events", () => {
  it("includes the owner's open due tickets and sprint boundaries, nothing else", async () => {
    const s = await setup();
    await createTicket({
      projectId: s.project.id,
      reporterId: s.member.id,
      assigneeId: s.owner.id,
      title: "Mine due soon",
      dueDate: "2026-12-14",
    });
    await createTicket({
      projectId: s.project.id,
      reporterId: s.member.id,
      assigneeId: s.member.id,
      title: "Member's ticket",
      dueDate: "2026-12-14",
    });
    await createTicket({
      projectId: s.project.id,
      reporterId: s.member.id,
      assigneeId: s.owner.id,
      title: "Already done",
      dueDate: "2026-12-14",
      status: "done",
    });
    await createTicket({
      projectId: s.project.id,
      reporterId: s.member.id,
      assigneeId: s.owner.id,
      title: "Too far out",
      dueDate: "2027-12-12",
    });
    await db.insert(S).values({
      projectId: s.project.id,
      name: "Sprint 9",
      state: "active",
      startDate: "2026-12-07",
      endDate: "2026-12-18",
      goal: "Ship it",
    });

    const events = await buildFeedEvents(s.ownerCtx, TODAY);
    const summaries = events.map((event) => event.summary);
    expect(summaries).toContain("ENG-1: Mine due soon");
    expect(summaries).not.toContain("ENG-2: Member's ticket");
    expect(summaries.some((summary) => summary.includes("Already done"))).toBe(false);
    expect(summaries.some((summary) => summary.includes("Too far out"))).toBe(false);
    expect(summaries).toContain("Sprint 9 starts");
    expect(summaries).toContain("Sprint 9 ends");
    const due = events.find((event) => event.summary.includes("Mine due soon"));
    expect(due).toMatchObject({ startDate: "2026-12-14", url: expect.stringContaining("/tickets/ENG-1") });
  });

  it("covers 30 days back and 12 months ahead, both ends included", async () => {
    const s = await setup();
    for (const dueDate of ["2026-11-10", "2026-11-11", "2027-12-11", "2027-12-12"]) {
      await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: dueDate, dueDate });
    }
    const events = await buildFeedEvents(s.ownerCtx, TODAY);
    expect(events.map((event) => event.startDate)).toEqual(["2026-11-11", "2027-12-11"]);
  });

  it("hides restricted-project tickets from members who are not listed", async () => {
    const s = await setup();
    const restricted = await createProject({ workspaceId: s.workspace.id, key: "SEC" });
    await db.insert(projectMembers).values({ projectId: restricted.id, userId: s.owner.id, role: "lead" });
    await restrictProject(restricted.id);
    await createTicket({
      projectId: restricted.id,
      reporterId: s.member.id,
      assigneeId: s.owner.id,
      title: "Secret's due",
      dueDate: "2026-12-14",
    });

    const memberCtx = await loadCtxForUser(s.member.id);
    const memberEvents = await buildFeedEvents(memberCtx, TODAY);
    expect(memberEvents.some((event) => event.summary.includes("Secret"))).toBe(false);

    const ownerEvents = await buildFeedEvents(s.ownerCtx, TODAY);
    expect(ownerEvents.some((event) => event.summary.includes("Secret"))).toBe(true);
  });
});

describe("personal due alerts (D7)", () => {
  it("notifies once per user+ticket+due date and refires when the date moves", async () => {
    const s = await setup();
    await db.insert(notificationPrefs).values({ userId: s.member.id, type: "due_soon", inApp: true, email: false });
    const todayTicket = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      assigneeId: s.member.id,
      title: "Due today",
      dueDate: "2026-12-11",
    });
    const tomorrowTicket = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      assigneeId: s.member.id,
      title: "Due tomorrow",
      dueDate: "2026-12-12",
    });
    await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      assigneeId: s.member.id,
      title: "Done already",
      dueDate: "2026-12-11",
      status: "done",
    });
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Unassigned", dueDate: "2026-12-11" });

    const at = (iso: string) => new Date(`${iso}T08:00:00Z`);
    expect(await scanDueAlerts(at("2026-12-11"))).toEqual({ alerted: 2 });
    expect(await scanDueAlerts(at("2026-12-11"))).toEqual({ alerted: 0 });

    const rows = await db.select().from(notifications).where(eq(notifications.userId, s.member.id));
    expect(rows.map((row) => row.type)).toEqual(["due_soon", "due_soon"]);
    expect(new Set(rows.map((row) => row.ticketId))).toEqual(new Set([todayTicket.id, tomorrowTicket.id]));

    // Move today's ticket to the 13th: on the 12th it refires once under its new date,
    // while tomorrow's ticket (already claimed for the 12th) stays silent.
    await db.update(I).set({ dueDate: "2026-12-13" }).where(eq(I.id, todayTicket.id));
    expect(await scanDueAlerts(at("2026-12-12"))).toEqual({ alerted: 1 });
    expect(await scanDueAlerts(at("2026-12-12"))).toEqual({ alerted: 0 });
    expect(await db.select().from(notifications).where(eq(notifications.userId, s.member.id))).toHaveLength(3);
  });

  it("the database itself enforces one alert per user+ticket+due date", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, assigneeId: s.member.id, dueDate: "2026-12-11" });
    await db.insert(ticketDueAlerts).values({ userId: s.member.id, ticketId: ticket.id, dueDate: "2026-12-11" });
    await expect(db.insert(ticketDueAlerts).values({ userId: s.member.id, ticketId: ticket.id, dueDate: "2026-12-11" })).rejects.toThrow();
  });
});
