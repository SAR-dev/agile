import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectMembers } from "@/db/schema/projects";
import { pagePermissions, pages, spaces } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { addItem, addTextItem, editSession, setItemHidden, setMeetingHidden, startSession, updateItem } from "@/lib/day-plan/service";
import { teamDay } from "@/lib/day-plan/team";
import { createMeeting } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { setNow } from "@/lib/time";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb, testDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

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

async function planWithSession(ctx: Ctx, workspaceId: string, projectId: string, times: { start: string; end: string }, title: string) {
  const ticket = await createTicket({ projectId, title });
  const item = await addItem(ctx, workspaceId, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
  const session = await startSession(ctx, workspaceId, item.id);
  await editSession(ctx, workspaceId, session.id, { startedAt: new Date(times.start), endedAt: new Date(times.end) });
  return { ticket, item, session };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("teamDay", () => {
  it("lists everyone who uses Day plan by name, with titles and their blocks", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T20:00:00Z`));
    try {
      await planWithSession(s.ownerCtx, s.workspace.id, s.project.id, { start: `${DAY}T09:00:00Z`, end: `${DAY}T10:00:00Z` }, "Owner work");
      // Two overlapping sessions for the member: covered once, not twice.
      const first = await planWithSession(
        s.memberCtx,
        s.workspace.id,
        s.project.id,
        { start: `${DAY}T11:00:00Z`, end: `${DAY}T12:00:00Z` },
        "Member work",
      );
      const second = await planWithSession(
        s.memberCtx,
        s.workspace.id,
        s.project.id,
        { start: `${DAY}T11:30:00Z`, end: `${DAY}T12:30:00Z` },
        "Member overlap",
      );
      expect(first.item.id).not.toBe(second.item.id);

      const team = await teamDay(s.memberCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
      // The viewer appears first.
      expect(team.rows.map((row) => row.name)).toEqual(["Ben Member", "Ana Owner"]);
      const [memberRow, ownerRow] = team.rows;
      expect(ownerRow).not.toHaveProperty("seconds");
      expect(memberRow?.blocks).toHaveLength(2);
      expect(memberRow?.blocks[0]?.startMinute).toBe(11 * 60);
      expect(memberRow?.blocks[0]?.endMinute).toBe(12 * 60);
      expect(memberRow?.blocks[1]?.endMinute).toBe(12 * 60 + 30);
      expect(memberRow?.plan[0]?.label).toContain("Member");
    } finally {
      setNow(null);
    }
  });

  it("leaves hidden items out for every viewer, including their owner", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T20:00:00Z`));
    try {
      const { item } = await planWithSession(
        s.ownerCtx,
        s.workspace.id,
        s.project.id,
        { start: `${DAY}T09:00:00Z`, end: `${DAY}T10:00:00Z` },
        "Secret",
      );
      await setItemHidden(s.ownerCtx, s.workspace.id, item.id, true);
      for (const viewer of [s.ownerCtx, s.memberCtx]) {
        const team = await teamDay(viewer, s.workspace.id, { day: DAY, timeZone: "UTC" });
        expect(team.rows[0]?.blocks).toHaveLength(0);
        expect(team.rows[0]?.plan).toEqual([]);
      }
    } finally {
      setNow(null);
    }
  });

  it("never sends another member's note or exact session times to the browser", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T20:00:00Z`));
    try {
      const ticket = await createTicket({ projectId: s.project.id, title: "Coordination work" });
      const item = await addItem(s.ownerCtx, s.workspace.id, {
        day: DAY,
        sourceType: "ticket",
        sourceId: ticket.id,
        note: "secret-note-xyz",
      });
      const session = await startSession(s.ownerCtx, s.workspace.id, item.id);
      await editSession(s.ownerCtx, s.workspace.id, session.id, {
        startedAt: new Date(`${DAY}T09:17:00Z`),
        endedAt: new Date(`${DAY}T09:43:00Z`),
      });

      for (const viewer of [s.memberCtx, s.ownerCtx]) {
        const team = await teamDay(viewer, s.workspace.id, { day: DAY, timeZone: "UTC" });
        const payload = JSON.stringify(team);
        expect(payload).not.toContain("secret-note-xyz");
        expect(payload).not.toContain("09:17");
        expect(payload).not.toContain("09:43");
        expect(payload).not.toContain(`${DAY}T09:17`);
        const row = team.rows.find((entry) => entry.userId === s.owner.id);
        // The block shows the half-hour slot the exact session rounds out to.
        expect(row?.blocks[0]).toMatchObject({ startMinute: 9 * 60, endMinute: 10 * 60 });
        expect(row?.plan[0]).toEqual({
          id: item.id,
          label: expect.stringContaining("Coordination work"),
          href: expect.any(String),
          running: false,
          plannedStartsAt: null,
          plannedEndedAt: null,
          phase: "next",
          blocked: false,
          blockerReason: null,
          meeting: false,
          allDay: false,
        });
        expect(row?.plan[0]).not.toHaveProperty("note");
        expect(row?.plan[0]).not.toHaveProperty("sessions");
      }
    } finally {
      setNow(null);
    }
  });

  it("keeps other workspaces out", async () => {
    const s = await setup();
    await expect(teamDay(s.outsiderCtx, s.workspace.id, { day: DAY })).rejects.toThrow();
  });

  it("marks running timers", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T10:00:00Z`));
    try {
      const ticket = await createTicket({ projectId: s.project.id });
      const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
      await startSession(s.ownerCtx, s.workspace.id, item.id);
      const team = await teamDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
      expect(team.rows[0]?.running).toBe(1);
      expect(team.rows[0]?.blocks[0]?.running).toBe(true);
    } finally {
      setNow(null);
    }
  });
});

describe("planned times and phases", () => {
  afterEach(() => setNow(null));
  const NEXT = "2026-12-23";

  async function plannedItem(s: Awaited<ReturnType<typeof setup>>, ctx: Ctx, title: string, start: string, end: string, day = DAY) {
    const ticket = await createTicket({ projectId: s.project.id, title });
    const item = await addItem(ctx, s.workspace.id, { day, sourceType: "ticket", sourceId: ticket.id });
    await updateItem(ctx, s.workspace.id, item.id, { plannedStartsAt: new Date(start), plannedEndedAt: new Date(end) });
    return item;
  }
  const ownerPlan = async (s: Awaited<ReturnType<typeof setup>>, day = DAY, timeZone = "UTC", ctx: Ctx = s.memberCtx) =>
    (await teamDay(ctx, s.workspace.id, { day, timeZone })).rows.find((row) => row.userId === s.owner.id);

  it("buckets the list as now/next/done, soonest first, with the viewer first", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T09:30:00Z`));
    const runningTicket = await createTicket({ projectId: s.project.id, title: "Running work" });
    const running = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: runningTicket.id });
    await startSession(s.ownerCtx, s.workspace.id, running.id);
    await plannedItem(s, s.ownerCtx, "Planned now", `${DAY}T09:00:00Z`, `${DAY}T10:00:00Z`);
    await plannedItem(s, s.ownerCtx, "Planned next", `${DAY}T11:00:00Z`, `${DAY}T12:00:00Z`);
    await plannedItem(s, s.ownerCtx, "Planned past", `${DAY}T07:00:00Z`, `${DAY}T08:00:00Z`);
    const untimedTicket = await createTicket({ projectId: s.project.id, title: "Untimed work" });
    await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: untimedTicket.id });
    const doneTicket = await createTicket({ projectId: s.project.id, title: "Marked done" });
    const done = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: doneTicket.id });
    await updateItem(s.ownerCtx, s.workspace.id, done.id, { status: "done" });
    // The member viewer has a plan of their own, so they appear first.
    await plannedItem(s, s.memberCtx, "Member plan", `${DAY}T13:00:00Z`, `${DAY}T14:00:00Z`);

    const team = await teamDay(s.memberCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(team.rows.map((row) => row.userId)).toEqual([s.member.id, s.owner.id]);
    const owner = team.rows[1];
    expect(owner?.plan.map((item) => item.phase)).toEqual(["now", "now", "next", "next", "done", "done"]);
    expect(owner?.plan.map((item) => item.label)).toEqual([
      expect.stringContaining("Planned now"),
      expect.stringContaining("Running work"),
      expect.stringContaining("Planned next"),
      expect.stringContaining("Untimed work"),
      expect.stringContaining("Planned past"),
      expect.stringContaining("Marked done"),
    ]);
    expect(owner?.plan[0]?.plannedStartsAt).toBe(`${DAY}T09:00:00.000Z`);
    expect(owner?.plan[2]?.plannedEndedAt).toBe(`${DAY}T12:00:00.000Z`);
  });

  it("draws planned blocks in the viewer's timezone, while untimed items stay on the picked date", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T00:00:00Z`));
    await plannedItem(s, s.ownerCtx, "Evening plan", `${DAY}T20:00:00Z`, `${DAY}T21:00:00Z`);
    const untimedTicket = await createTicket({ projectId: s.project.id, title: "Untimed owner work" });
    await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: untimedTicket.id });

    const utc = await ownerPlan(s);
    expect(utc?.blocks).toMatchObject([{ startMinute: 20 * 60, endMinute: 21 * 60, planned: true, upcoming: true }]);
    expect(utc?.blocks[0]?.label).toContain("Evening plan");

    // 20:00Z is 05:00 the next day in Tokyo: the planned block follows the instant.
    const tokyoNext = await ownerPlan(s, NEXT, "Asia/Tokyo");
    expect(tokyoNext?.blocks).toMatchObject([{ startMinute: 5 * 60, endMinute: 6 * 60, planned: true }]);
    expect(tokyoNext?.plan.map((item) => item.label)).toEqual([expect.stringContaining("Evening plan")]);

    // The untimed item stays on the owner's picked date, so Tokyo's DAY view has it and NEXT does not.
    const tokyoDay = await ownerPlan(s, DAY, "Asia/Tokyo");
    expect(tokyoDay?.plan.map((item) => item.label)).toEqual([expect.stringContaining("Untimed owner work")]);
    expect(tokyoDay?.blocks).toEqual([]);
  });

  it("shares the blocker reason and plain-text label, but never the note", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T08:00:00Z`));
    const item = await addTextItem(s.ownerCtx, s.workspace.id, { day: DAY, text: "support rotation" });
    await updateItem(s.ownerCtx, s.workspace.id, item.id, { note: "secret-note-xyz", blocked: true, blockerReason: "Waiting on access" });
    await updateItem(s.ownerCtx, s.workspace.id, item.id, {
      plannedStartsAt: new Date(`${DAY}T09:00:00Z`),
      plannedEndedAt: new Date(`${DAY}T10:00:00Z`),
    });

    const team = await teamDay(s.memberCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    const payload = JSON.stringify(team);
    expect(payload).toContain("Waiting on access");
    expect(payload).not.toContain("secret-note-xyz");
    const row = team.rows.find((entry) => entry.userId === s.owner.id);
    expect(row?.plan[0]).toMatchObject({ label: "support rotation", href: null, blocked: true, blockerReason: "Waiting on access" });
    expect(row?.blocks).toMatchObject([{ label: "support rotation", planned: true, blocked: true }]);
  });

  it("leaves hidden planned items out of the team view for every viewer", async () => {
    const s = await setup();
    setNow(new Date(`${DAY}T08:00:00Z`));
    const ticket = await createTicket({ projectId: s.project.id, title: "Hidden plan" });
    const item = await addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id, hidden: true });
    await updateItem(s.ownerCtx, s.workspace.id, item.id, {
      plannedStartsAt: new Date(`${DAY}T09:00:00Z`),
      plannedEndedAt: new Date(`${DAY}T10:00:00Z`),
    });
    for (const viewer of [s.ownerCtx, s.memberCtx]) {
      expect(await ownerPlan(s, DAY, "UTC", viewer)).toMatchObject({ blocks: [], plan: [] });
    }
  });
});

describe("teamDay follows the day view's rules", () => {
  afterEach(() => setNow(null));
  const NEXT = "2026-12-23";
  const at = (value: string) => setNow(new Date(value));
  type Setup = Awaited<ReturnType<typeof setup>>;

  async function ownerItem(s: Setup, hidden = false) {
    const ticket = await createTicket({ projectId: s.project.id, title: "Team work" });
    return addItem(s.ownerCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id, hidden });
  }
  async function meeting(s: Setup, startsAt: string) {
    await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "1:1",
      meetingDate: DAY,
      startsAt,
      durationMinutes: 60,
      attendeeIds: [s.owner.id],
    });
  }
  const ownerRow = async (s: Setup, day = DAY, timeZone = "UTC", ctx = s.memberCtx) =>
    (await teamDay(ctx, s.workspace.id, { day, timeZone })).rows.find((row) => row.userId === s.owner.id);

  it("leaves hidden meetings out, and unhiding adds no plan item", async () => {
    const s = await setup();
    at(`${DAY}T12:00:00Z`);
    await ownerItem(s);
    await meeting(s, `${DAY}T09:00:00Z`);
    const meetingId = (await ownerRow(s))?.blocks[0]?.id.replace("meeting:", "") ?? "";
    await setMeetingHidden(s.ownerCtx, s.workspace.id, { meetingId, day: DAY, hidden: true });
    for (const viewer of [s.ownerCtx, s.memberCtx]) {
      const hidden = await ownerRow(s, DAY, "UTC", viewer);
      expect(hidden?.blocks).toEqual([]);
      expect(hidden?.plan.map((item) => item.label)).toEqual([expect.stringContaining("Team work")]);
    }
    await setMeetingHidden(s.ownerCtx, s.workspace.id, { meetingId, day: DAY, hidden: false });
    // Unhiding a meeting brings back its block and its list entry, without creating a plan item.
    const row = await ownerRow(s);
    expect(row?.blocks).toHaveLength(1);
    expect(row?.plan.filter((item) => !item.meeting).map((item) => item.label)).toEqual([expect.stringContaining("Team work")]);
    expect(row?.plan.filter((item) => item.meeting).map((item) => item.label)).toEqual(["1:1"]);
  });

  it("places a meeting on the viewer's day, upcoming until it starts", async () => {
    const s = await setup();
    at(`${DAY}T00:00:00Z`);
    await ownerItem(s);
    await meeting(s, `${DAY}T20:00:00Z`);
    expect((await ownerRow(s))?.blocks).toMatchObject([{ startMinute: 20 * 60, endMinute: 21 * 60, upcoming: true }]);
    expect((await ownerRow(s, DAY, "Asia/Tokyo"))?.blocks).toEqual([]);
    expect((await ownerRow(s, NEXT, "Asia/Tokyo"))?.blocks).toMatchObject([{ startMinute: 300, endMinute: 360, upcoming: true }]);
  });

  it("keeps a timer across midnight, caps it, and masks titles from viewers without project access", async () => {
    const s = await setup();
    const item = await ownerItem(s);
    at(`${DAY}T20:00:00Z`);
    await startSession(s.ownerCtx, s.workspace.id, item.id);
    at(`${NEXT}T01:00:00Z`);
    const viewer: Ctx = { ...s.memberCtx, restrictedProjects: new Set([s.project.id]) };
    const next = await ownerRow(s, NEXT, "UTC", viewer);
    expect(next).toMatchObject({ running: 1, blocks: [{ startMinute: 0, endMinute: 60 }] });
    expect(next?.blocks[0]?.label).toBe("");

    // The 12-hour cap ends the block at 08:00 on NEXT even days later.
    at("2026-12-24T12:00:00Z");
    expect((await ownerRow(s, NEXT))?.blocks).toMatchObject([{ startMinute: 0, endMinute: 8 * 60 }]);
  });

  it("drops people who left the workspace", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id });
    await addItem(s.memberCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    await testDb.delete(memberships).where(eq(memberships.userId, s.member.id));
    expect((await teamDay(s.ownerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" })).rows).toEqual([]);
  });

  it("masks restricted-project ticket titles from viewers who cannot open them (P8)", async () => {
    const s = await setup();
    const viewerUser = await createUser({ name: "Dan Viewer" });
    await createMembership({ workspaceId: s.workspace.id, userId: viewerUser.id, role: "member" });
    const secretProject = await createProject({ workspaceId: s.workspace.id, key: "SEC" });
    await restrictProject(secretProject.id);
    await testDb.insert(projectMembers).values([
      { projectId: secretProject.id, userId: s.owner.id, role: "lead" },
      { projectId: secretProject.id, userId: s.member.id, role: "member" },
    ]);
    const secretTitle = "Confidential launch plan";
    const ticket = await createTicket({ projectId: secretProject.id, title: secretTitle });
    const item = await addItem(s.memberCtx, s.workspace.id, { day: DAY, sourceType: "ticket", sourceId: ticket.id });
    const session = await startSession(s.memberCtx, s.workspace.id, item.id);
    await editSession(s.memberCtx, s.workspace.id, session.id, {
      startedAt: new Date(`${DAY}T09:00:00Z`),
      endedAt: new Date(`${DAY}T10:00:00Z`),
    });

    // The item owner sees their own title.
    const own = await teamDay(s.memberCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    expect(own.rows.find((row) => row.userId === s.member.id)?.blocks[0]?.label).toContain(secretTitle);

    // A workspace member without access to SEC sees no title and no link.
    const viewerCtx = await loadCtxForUser(viewerUser.id);
    const team = await teamDay(viewerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    const memberRow = team.rows.find((row) => row.userId === s.member.id);
    expect(memberRow?.blocks[0]?.label).toBe("");
    expect(memberRow?.blocks[0]?.href).toBeNull();
    expect(memberRow?.plan[0]?.label).toBe("");
    expect(memberRow?.plan[0]?.href).toBeNull();
    expect(JSON.stringify(team)).not.toContain(secretTitle);
  });

  it("masks restricted wiki page titles in another member's team day (P8)", async () => {
    const s = await setup();
    const viewerUser = await createUser({ name: "Eve Viewer" });
    await createMembership({ workspaceId: s.workspace.id, userId: viewerUser.id, role: "member" });
    const [space] = await testDb
      .insert(spaces)
      .values({ workspaceId: s.workspace.id, key: "SECRET", name: "Secret", createdBy: s.owner.id })
      .returning();
    if (!space) throw new Error("Missing secret space");
    const [page] = await testDb
      .insert(pages)
      .values({ spaceId: space.id, title: "Private roadmap", createdBy: s.owner.id, inheritSpaceAccess: false })
      .returning();
    if (!page) throw new Error("Missing private page");
    await testDb.insert(pagePermissions).values({ pageId: page.id, userId: s.member.id, access: "view" });
    const item = await addItem(s.memberCtx, s.workspace.id, { day: DAY, sourceType: "page", sourceId: page.id });
    const session = await startSession(s.memberCtx, s.workspace.id, item.id);
    await editSession(s.memberCtx, s.workspace.id, session.id, {
      startedAt: new Date(`${DAY}T09:00:00Z`),
      endedAt: new Date(`${DAY}T10:00:00Z`),
    });

    const viewerCtx = await loadCtxForUser(viewerUser.id);
    const team = await teamDay(viewerCtx, s.workspace.id, { day: DAY, timeZone: "UTC" });
    const memberRow = team.rows.find((row) => row.userId === s.member.id);
    expect(memberRow?.blocks[0]?.label).toBe("");
    expect(memberRow?.plan[0]?.label).toBe("");
    expect(memberRow?.plan[0]?.href).toBeNull();
    expect(JSON.stringify(team)).not.toContain("Private roadmap");
  });
});
