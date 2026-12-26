import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectMembers } from "@/db/schema/projects";
import { pagePermissions, pages, spaces } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { addItem, editSession, setItemHidden, setMeetingHidden, startSession } from "@/lib/day-plan/service";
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
  it("lists everyone who uses Day plan by name, with titles and covered time", async () => {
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
      expect(team.rows.map((row) => row.name)).toEqual(["Ana Owner", "Ben Member"]);
      const [ownerRow, memberRow] = team.rows;
      expect(ownerRow?.seconds).toBe(3600);
      // 11:00-12:30 wall clock = 90 minutes, though the sessions add up to 2 hours.
      expect(memberRow?.seconds).toBe(90 * 60);
      expect(memberRow?.blocks).toHaveLength(2);
      expect(memberRow?.blocks[0]?.startMinute).toBe(11 * 60);
      expect(memberRow?.plan[0]?.source?.target).toContain("Member");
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
        expect(team.rows[0]?.seconds).toBe(0);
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
      expect(await ownerRow(s, DAY, "UTC", viewer)).toMatchObject({ blocks: [], seconds: 0 });
    }
    await setMeetingHidden(s.ownerCtx, s.workspace.id, { meetingId, day: DAY, hidden: false });
    expect((await ownerRow(s))?.plan.map((item) => item.sourceType)).toEqual(["ticket"]);
  });

  it("places a meeting on the viewer's day and does not count it before it happens", async () => {
    const s = await setup();
    at(`${DAY}T00:00:00Z`);
    await ownerItem(s);
    await meeting(s, `${DAY}T20:00:00Z`);
    expect((await ownerRow(s))?.seconds).toBe(0);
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
    expect(next).toMatchObject({ seconds: 3600, running: 1, blocks: [{ startMinute: 0, endMinute: 60 }] });
    expect(next?.blocks[0]?.label).toBe("");

    at("2026-12-24T12:00:00Z");
    expect((await ownerRow(s, NEXT))?.seconds).toBe(8 * 3600);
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
    expect(memberRow?.plan[0]?.source).toBeNull();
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
    expect(memberRow?.plan[0]?.source).toBeNull();
    expect(JSON.stringify(team)).not.toContain("Private roadmap");
  });
});
