import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/lib/auth/crypto";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { buildFeedEvents } from "@/lib/feeds/service";
import {
  addActionItem,
  archiveMeeting,
  createMeeting,
  createTicketFromActionItem,
  deleteActionItem,
  getMeeting,
  listMeetings,
  listMeetingsInRange,
  moveActionItem,
  recreateAgendaPage,
  reorderActionItem,
  restoreMeeting,
  updateActionItem,
  updateMeeting,
} from "@/lib/meetings/service";
import type { Ctx, ProjectRole } from "@/lib/permissions/can";
import { globalSearch } from "@/lib/search/service";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import { createSpace } from "@/lib/wiki/spaces";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member", projectRole?: ProjectRole): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: projectRole ? new Map([[project.id, projectRole]]) : new Map(),
    restrictedProjects: projectRole ? new Set([project.id]) : new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  return {
    owner,
    member,
    workspace,
    project,
    ownerCtx,
    memberCtx: ctxFor(member.id, "member"),
    viewerCtx: ctxFor(member.id, "member", "viewer"),
    ctxFor,
  };
}

type S = Awaited<ReturnType<typeof setup>>;

/** A "today" before every fixture date: the whole project lands in the upcoming list, in one page. */
const LONG_AGO = "2000-01-01";

async function listAll(ctx: Ctx, workspaceId: string, projectKey = "ENG") {
  return (await listMeetings(ctx, workspaceId, { projectKey, scope: "upcoming", today: LONG_AGO, limit: 100 })).items;
}

async function docSpace(s: S) {
  return createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
}

async function createOne(s: S, spaceKey = "DOCS") {
  return createMeeting(s.ownerCtx, s.workspace.id, {
    projectKey: "ENG",
    spaceKey,
    title: "Sprint planning",
    meetingDate: "2026-12-16",
    attendeeIds: [s.member.id],
  });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("meetings", () => {
  it("creates a meeting with an agenda wiki page (skeleton published) and attendees", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);

    expect(meeting.title).toBe("Sprint planning");
    expect(meeting.agenda).toMatchObject({ spaceKey: "DOCS", title: "Sprint planning", canEdit: true });
    expect(meeting.attendees).toEqual([{ id: s.member.id, name: "Member", avatarUrl: null }]);

    const listed = await listAll(s.memberCtx, s.workspace.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: meeting.id, meetingDate: "2026-12-16", actionItemCount: 0 });
  });

  it("converts an action item into a project ticket exactly once", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const withItem = await addActionItem(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      label: "Draft migration notes",
    });
    const item = withItem.actionItems[0];
    expect(item?.ticket).toBeNull();
    if (!item) throw new Error("action item missing");
    const itemId = item.id;

    const before = (await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length;
    const converted = await createTicketFromActionItem(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: itemId,
    });
    const created = converted.actionItems[0]?.ticket;
    expect(created).toMatchObject({ projectKey: "ENG", title: "Draft migration notes" });
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before + 1);

    // Second conversion is a no-op returning the same ticket.
    const again = await createTicketFromActionItem(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: itemId,
    });
    expect(again.actionItems[0]?.ticket?.key).toBe(created?.key);
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before + 1);
  });

  it("updates outcomes and title for editors", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const updated = await updateMeeting(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      outcomes: "Ship on Friday",
      title: "Sprint planning (updated)",
    });
    expect(updated.outcomes).toBe("Ship on Friday");
    expect(updated.title).toBe("Sprint planning (updated)");
    const cleared = await updateMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id, outcomes: null });
    expect(cleared.outcomes).toBeNull();
  });

  it("lets workspace members write even as project viewers, and rejects outsiders", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);

    // Meetings are workspace-level: a project "viewer" is still a workspace member who may write.
    const created = await createMeeting(s.viewerCtx, s.workspace.id, {
      projectKey: "ENG",
      spaceKey: "DOCS",
      title: "Nope",
      meetingDate: "2026-12-17",
      attendeeIds: [],
    });
    expect(created.title).toBe("Nope");
    await expect(addActionItem(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, label: "Follow up" })).resolves.toBeDefined();
    // Viewers can still read.
    expect((await getMeeting(s.viewerCtx, s.workspace.id, meeting.id)).id).toBe(meeting.id);

    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(getMeeting(outsiderCtx, s.workspace.id, meeting.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listAll(outsiderCtx, s.workspace.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("requires space edit access to create, and hides agendas the caller cannot view", async () => {
    const s = await setup();
    await createSpace(s.ownerCtx, s.workspace.id, { key: "SECRET", name: "Secret", description: null });
    // Make the space view-for-nobody by default: createSpace defaults drive access;
    // members have no spaceMembers row, so set default to none via direct service below.
    const { db } = await import("@/db/index");
    const { spaces } = await import("@/db/schema/wiki");
    const { eq } = await import("drizzle-orm");
    await db.update(spaces).set({ defaultAccess: "none" }).where(eq(spaces.key, "SECRET"));

    await expect(
      createMeeting(s.memberCtx, s.workspace.id, {
        projectKey: "ENG",
        spaceKey: "SECRET",
        title: "Nope",
        meetingDate: "2026-12-17",
        attendeeIds: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const meeting = await createMeeting(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      spaceKey: "SECRET",
      title: "Secret planning",
      meetingDate: "2026-12-16",
      attendeeIds: [],
    });
    const seenByMember = await getMeeting(s.memberCtx, s.workspace.id, meeting.id);
    expect(seenByMember.title).toBe("Secret planning");
    expect(seenByMember.agenda).toBeNull();
    expect(seenByMember.agendaState).toBe("restricted");
    const listed = await listAll(s.memberCtx, s.workspace.id);
    expect(listed[0]?.agenda).toBeNull();
    expect(listed[0]?.agendaState).toBe("restricted");
  });

  it("rejects attendees who are not workspace members", async () => {
    const s = await setup();
    await docSpace(s);
    const stranger = await createUser();
    await expect(
      createMeeting(s.ownerCtx, s.workspace.id, {
        projectKey: "ENG",
        spaceKey: "DOCS",
        title: "Bad attendees",
        meetingDate: "2026-12-16",
        attendeeIds: [stranger.id],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await listAll(s.ownerCtx, s.workspace.id)).toEqual([]);
    // Validation runs before any page is created: no orphan agenda pages.
    const { db } = await import("@/db/index");
    const { pages } = await import("@/db/schema/wiki");
    expect(await db.select({ id: pages.id }).from(pages)).toEqual([]);
  });

  it("stamps exactly one ticket under concurrent conversion attempts", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const withItem = await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Concurrent item" });
    const item = withItem.actionItems[0];
    if (!item) throw new Error("action item missing");

    const before = (await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length;
    const [a, b] = await Promise.all([
      createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id }),
      createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id }),
    ]);
    expect(a.actionItems[0]?.ticket?.key).toBe(b.actionItems[0]?.ticket?.key);
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before + 1);
  });

  it("bumps updatedAt on edit (set_updated_at trigger)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    await new Promise((resolve) => setTimeout(resolve, 15));
    const updated = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, outcomes: "Later" });
    expect(updated.updatedAt > meeting.updatedAt).toBe(true);
  });

  it("syncs the agenda page title and untouched skeleton date on rename/reschedule", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    expect(meeting.agenda).not.toBeNull();
    const pageId = meeting.agenda?.pageId;
    if (!pageId) throw new Error("agenda missing");

    await updateMeeting(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      title: "Sprint planning 2",
      meetingDate: "2026-12-20",
    });

    const { db } = await import("@/db/index");
    const { pages, pageVersions } = await import("@/db/schema/wiki");
    const { eq, desc } = await import("drizzle-orm");
    const [page] = await db.select({ title: pages.title }).from(pages).where(eq(pages.id, pageId));
    expect(page?.title).toBe("Sprint planning 2");
    const [version] = await db
      .select({ contentJson: pageVersions.contentJson })
      .from(pageVersions)
      .where(eq(pageVersions.pageId, pageId))
      .orderBy(desc(pageVersions.versionNumber))
      .limit(1);
    expect(JSON.stringify(version?.contentJson)).toContain("2026-12-20");
    expect(JSON.stringify(version?.contentJson)).not.toContain("2026-12-16");
  });

  it("reports archived agendas as missing and recreates a fresh agenda page", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const pageId = meeting.agenda?.pageId;
    if (!pageId) throw new Error("agenda missing");
    const { archivePage } = await import("@/lib/wiki/pages");
    await archivePage(s.ownerCtx, s.workspace.id, "DOCS", pageId);

    const missing = await getMeeting(s.ownerCtx, s.workspace.id, meeting.id);
    expect(missing.agenda).toBeNull();
    expect(missing.agendaState).toBe("missing");

    const recreated = await recreateAgendaPage(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, spaceKey: "DOCS" });
    expect(recreated.agendaState).toBe("ok");
    expect(recreated.agenda?.pageId).not.toBe(pageId);
    expect(recreated.agenda?.title).toBe("Sprint planning");

    // Recreating again while a live agenda exists is refused.
    await expect(recreateAgendaPage(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, spaceKey: "DOCS" })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("drops attendees who are no longer workspace members on read", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    expect(meeting.attendees.map((a) => a.id)).toEqual([s.member.id]);

    const { db } = await import("@/db/index");
    const { memberships } = await import("@/db/schema/workspaces");
    const { and, eq } = await import("drizzle-orm");
    await db.delete(memberships).where(and(eq(memberships.workspaceId, s.workspace.id), eq(memberships.userId, s.member.id)));

    const after = await getMeeting(s.ownerCtx, s.workspace.id, meeting.id);
    expect(after.attendees).toEqual([]);
  });

  it("localizes the agenda skeleton headings by locale", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createMeeting(
      s.ownerCtx,
      s.workspace.id,
      { projectKey: "ENG", spaceKey: "DOCS", title: "週次同期", meetingDate: "2026-12-16", attendeeIds: [] },
      "ja",
    );
    const pageId = meeting.agenda?.pageId;
    if (!pageId) throw new Error("agenda missing");
    const { db } = await import("@/db/index");
    const { pageVersions } = await import("@/db/schema/wiki");
    const { eq } = await import("drizzle-orm");
    const [version] = await db
      .select({ contentJson: pageVersions.contentJson })
      .from(pageVersions)
      .where(eq(pageVersions.pageId, pageId))
      .limit(1);
    const text = JSON.stringify(version?.contentJson);
    expect(text).toContain("議題");
    expect(text).toContain("メモ");
    expect(text).not.toContain("Agenda");
  });
  it("only resolves a meeting under its own project", async () => {
    const s = await setup();
    await docSpace(s);
    await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    const meeting = await createOne(s);

    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id, { projectKey: "ENG" })).projectKey).toBe("ENG");
    await expect(getMeeting(s.ownerCtx, s.workspace.id, meeting.id, { projectKey: "OPS" })).rejects.toBeInstanceOf(NotFoundError);
    // Without a pinned project the lookup still works (actions address meetings by id).
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).id).toBe(meeting.id);
  });

  it("refuses a stale save instead of overwriting someone else's edit", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const seen = meeting.updatedAt;

    const first = await updateMeeting(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      outcomes: "Owner's outcome",
      expectedUpdatedAt: seen,
    });
    expect(first.updatedAt).not.toBe(seen);

    await expect(
      updateMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id, outcomes: "Member's outcome", expectedUpdatedAt: seen }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).outcomes).toBe("Owner's outcome");

    // Saving against the marker the editor last received works.
    const retried = await updateMeeting(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      outcomes: "Member's outcome",
      expectedUpdatedAt: first.updatedAt,
    });
    expect(retried.outcomes).toBe("Member's outcome");
  });

  it("lets exactly one of two concurrent saves with the same marker win", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const results = await Promise.allSettled([
      updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, outcomes: "A", expectedUpdatedAt: meeting.updatedAt }),
      updateMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id, outcomes: "B", expectedUpdatedAt: meeting.updatedAt }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected");
    expect(lost?.status === "rejected" && lost.reason).toBeInstanceOf(ConflictError);
  });

  it("applies attendee changes as a difference and bumps the save marker", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    expect(meeting.attendees.map((a) => a.id)).toEqual([s.member.id]);

    const both = await updateMeeting(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      attendeeIds: [s.member.id, s.owner.id],
      expectedUpdatedAt: meeting.updatedAt,
    });
    expect(both.attendees.map((a) => a.id).sort()).toEqual([s.member.id, s.owner.id].sort());
    // An attendee-only change touches no meetings column, yet must still move the marker.
    expect(both.updatedAt).not.toBe(meeting.updatedAt);

    const onlyOwner = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, attendeeIds: [s.owner.id] });
    expect(onlyOwner.attendees.map((a) => a.id)).toEqual([s.owner.id]);
    // Re-sending the same list changes nothing.
    const same = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, attendeeIds: [s.owner.id] });
    expect(same.updatedAt).toBe(onlyOwner.updatedAt);
  });

  it("edits and deletes open action items, and keeps converted ones", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    await addActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, label: "Drft notes" });
    const withItems = await addActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, label: "Book room" });
    const typoId = withItems.actionItems.find((i) => i.label === "Drft notes")?.id;
    const bookId = withItems.actionItems.find((i) => i.label === "Book room")?.id;
    if (!typoId || !bookId) throw new Error("action items missing");

    const fixed = await updateActionItem(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: typoId,
      label: "  Draft notes  ",
    });
    expect(fixed.actionItems.find((i) => i.id === typoId)?.label).toBe("Draft notes");

    const afterDelete = await deleteActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: bookId });
    expect(afterDelete.actionItems.map((i) => i.label)).toEqual(["Draft notes"]);
    expect(afterDelete.actionItemCount).toBe(1);

    // Once converted the item is the record of its ticket: it can no longer change or disappear.
    await createTicketFromActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: typoId });
    await expect(
      updateActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: typoId, label: "Other" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(deleteActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: typoId })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).actionItems[0]?.ticket).not.toBeNull();
  });

  it("lets viewers edit action items, but keeps items scoped to their meeting", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const other = await createMeeting(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      spaceKey: "DOCS",
      title: "Retro",
      meetingDate: "2026-12-17",
      attendeeIds: [],
    });
    const item = (await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Follow up" })).actionItems[0];
    if (!item) throw new Error("action item missing");

    const updated = await updateActionItem(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id, label: "x" });
    expect(updated.actionItems[0]?.label).toBe("x");
    // The item belongs to `meeting`, so addressing it through `other` is a miss, not a write.
    await expect(deleteActionItem(s.ownerCtx, s.workspace.id, { meetingId: other.id, actionItemId: item.id })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).actionItems).toHaveLength(1);
    const deleted = await deleteActionItem(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id });
    expect(deleted.actionItems).toHaveLength(0);
  });

  it("resolves agenda states per meeting in one list (ok and missing side by side)", async () => {
    const s = await setup();
    await docSpace(s);
    const live = await createOne(s);
    const gone = await createMeeting(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      spaceKey: "DOCS",
      title: "Old sync",
      meetingDate: "2026-12-01",
      attendeeIds: [],
    });
    const { archivePage } = await import("@/lib/wiki/pages");
    await archivePage(s.ownerCtx, s.workspace.id, "DOCS", gone.agenda?.pageId ?? "");

    const list = await listAll(s.memberCtx, s.workspace.id);
    expect(list.find((m) => m.id === live.id)?.agendaState).toBe("ok");
    expect(list.find((m) => m.id === live.id)?.agenda?.title).toBe("Sprint planning");
    expect(list.find((m) => m.id === gone.id)?.agendaState).toBe("missing");
    expect(list.find((m) => m.id === gone.id)?.agenda).toBeNull();
  });

  it("never forks the agenda when two recreations race", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const { archivePage } = await import("@/lib/wiki/pages");
    await archivePage(s.ownerCtx, s.workspace.id, "DOCS", meeting.agenda?.pageId ?? "");

    const results = await Promise.allSettled([
      recreateAgendaPage(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, spaceKey: "DOCS" }),
      recreateAgendaPage(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, spaceKey: "DOCS" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) {
      if (r.status === "rejected") expect([ConflictError, ValidationError].some((E) => r.reason instanceof E)).toBe(true);
    }
    const after = await getMeeting(s.ownerCtx, s.workspace.id, meeting.id);
    expect(after.agendaState).toBe("ok");
  });
  describe("list pagination", () => {
    async function seed(s: S) {
      await docSpace(s);
      const make = (title: string, meetingDate: string) =>
        createMeeting(s.ownerCtx, s.workspace.id, { projectKey: "ENG", spaceKey: "DOCS", title, meetingDate, attendeeIds: [] });
      // Created in this order, so the two 12-16 meetings tie on date and are told apart by creation time.
      for (const [title, date] of [
        ["Past 10", "2026-12-10"],
        ["Past 12", "2026-12-12"],
        ["Today A", "2026-12-16"],
        ["Today B", "2026-12-16"],
        ["Next 20", "2026-12-20"],
        ["Next 25", "2026-12-25"],
      ] as const) {
        await make(title, date);
      }
      return make;
    }
    const TODAY = "2026-12-16";

    it("splits upcoming and past in the database and orders each the right way round", async () => {
      const s = await setup();
      await seed(s);
      const upcoming = await listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "upcoming", today: TODAY });
      const past = await listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "past", today: TODAY });
      expect(upcoming.items.map((m) => m.title)).toEqual(["Today A", "Today B", "Next 20", "Next 25"]);
      expect(past.items.map((m) => m.title)).toEqual(["Past 12", "Past 10"]);
      expect(upcoming.nextCursor).toBeNull();
      expect(past.nextCursor).toBeNull();
    });

    it("filters by title search and kind in the database", async () => {
      const s = await setup();
      await seed(s);
      await createMeeting(s.ownerCtx, s.workspace.id, {
        projectKey: "ENG",
        spaceKey: "DOCS",
        title: "Standup 17",
        meetingDate: "2026-12-17",
        attendeeIds: [],
        kind: "standup",
      });

      // ilike: lower-case input still matches the capitalised title.
      const search = await listMeetings(s.memberCtx, s.workspace.id, {
        projectKey: "ENG",
        scope: "upcoming",
        today: TODAY,
        query: "today",
      });
      expect(search.items.map((m) => m.title)).toEqual(["Today A", "Today B"]);

      const standups = await listMeetings(s.memberCtx, s.workspace.id, {
        projectKey: "ENG",
        scope: "upcoming",
        today: TODAY,
        kind: "standup",
      });
      expect(standups.items.map((m) => m.title)).toEqual(["Standup 17"]);
      const retros = await listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "upcoming", today: TODAY, kind: "retro" });
      expect(retros.items).toEqual([]);
    });

    it("pages through ties across a page boundary without skipping or repeating a row", async () => {
      const s = await setup();
      const make = await seed(s);
      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const page: Awaited<ReturnType<typeof listMeetings>> = await listMeetings(s.memberCtx, s.workspace.id, {
          projectKey: "ENG",
          scope: "upcoming",
          today: TODAY,
          limit: 1,
          cursor,
        });
        seen.push(...page.items.map((m) => m.title));
        cursor = page.nextCursor;
        pages += 1;
        // A meeting added mid-walk, behind the cursor's position in date order, never shifts later pages.
        if (pages === 1) await make("Added later", "2026-12-18");
      } while (cursor && pages < 10);
      expect(seen).toEqual(["Today A", "Today B", "Added later", "Next 20", "Next 25"]);
      expect(new Set(seen).size).toBe(seen.length);
    });

    it("pages the past list newest first", async () => {
      const s = await setup();
      await seed(s);
      const first = await listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "past", today: TODAY, limit: 1 });
      expect(first.items.map((m) => m.title)).toEqual(["Past 12"]);
      expect(first.nextCursor).not.toBeNull();
      const second = await listMeetings(s.memberCtx, s.workspace.id, {
        projectKey: "ENG",
        scope: "past",
        today: TODAY,
        limit: 1,
        cursor: first.nextCursor,
      });
      expect(second.items.map((m) => m.title)).toEqual(["Past 10"]);
      expect(second.nextCursor).toBeNull();
    });

    it("rejects malformed cursors and cursors issued for the other list", async () => {
      const s = await setup();
      await seed(s);
      await expect(
        listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "upcoming", today: TODAY, cursor: "not-a-cursor" }),
      ).rejects.toBeInstanceOf(ValidationError);
      const upcoming = await listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "upcoming", today: TODAY, limit: 1 });
      await expect(
        listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "past", today: TODAY, cursor: upcoming.nextCursor }),
      ).rejects.toMatchObject({ key: "invalidCursor" });
    });

    it("keeps the split the first page used even if the day rolls over between pages", async () => {
      const s = await setup();
      await seed(s);
      const first = await listMeetings(s.memberCtx, s.workspace.id, { projectKey: "ENG", scope: "upcoming", today: TODAY, limit: 2 });
      // A later request says it is already the 21st; the cursor still pins the 16th.
      const second = await listMeetings(s.memberCtx, s.workspace.id, {
        projectKey: "ENG",
        scope: "upcoming",
        today: "2026-12-21",
        limit: 2,
        cursor: first.nextCursor,
      });
      expect(second.items.map((m) => m.title)).toEqual(["Next 20", "Next 25"]);
    });
  });

  it("creates the ticket and stamps the item in one transaction: a failed stamp leaves no ticket behind", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const item = (await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Atomic item" })).actionItems[0];
    if (!item) throw new Error("action item missing");
    const { db } = await import("@/db/index");

    const before = (await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length;
    await db.execute(sql`
      CREATE FUNCTION meetings_test_fail_stamp() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'stamp failed'; END;
      $$ LANGUAGE plpgsql`);
    await db.execute(sql`
      CREATE TRIGGER meetings_test_fail_stamp BEFORE UPDATE ON meeting_action_items
      FOR EACH ROW EXECUTE FUNCTION meetings_test_fail_stamp()`);
    try {
      await expect(
        createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id }),
      ).rejects.toThrow();
    } finally {
      await db.execute(sql`DROP TRIGGER meetings_test_fail_stamp ON meeting_action_items`);
      await db.execute(sql`DROP FUNCTION meetings_test_fail_stamp()`);
    }
    // Nothing was created, nothing was linked, and the item still reads as open.
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before);
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).actionItems[0]?.ticket).toBeNull();

    // The retry creates exactly one ticket (no duplicate from the failed attempt).
    const retried = await createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id });
    expect(retried.actionItems[0]?.ticket?.title).toBe("Atomic item");
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before + 1);
  });

  it("throws catalog keys (with English fallback text) so the UI can localize every service error", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const item = (await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Item" })).actionItems[0];
    if (!item) throw new Error("action item missing");

    const missing = await getMeeting(s.ownerCtx, s.workspace.id, crypto.randomUUID()).catch((e: unknown) => e);
    expect(missing).toBeInstanceOf(NotFoundError);
    expect(missing).toMatchObject({ key: "meetings.notFound", message: en.errors.meetings.notFound });

    const stale = await updateMeeting(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      outcomes: "x",
      expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
    }).catch((e: unknown) => e);
    expect(stale).toBeInstanceOf(ConflictError);
    expect(stale).toMatchObject({ key: "meetings.conflict" });

    const stranger = await createUser();
    const badAttendees = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, attendeeIds: [stranger.id] }).catch(
      (e: unknown) => e,
    );
    expect(badAttendees).toMatchObject({ key: "meetings.attendeesInvalid" });

    const noItem = await deleteActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: crypto.randomUUID() }).catch(
      (e: unknown) => e,
    );
    expect(noItem).toMatchObject({ key: "meetings.actionItemNotFound" });

    await createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id });
    const converted = await updateActionItem(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: item.id,
      label: "Other",
    }).catch((e: unknown) => e);
    expect(converted).toMatchObject({ key: "meetings.actionItemConverted" });

    const exists = await recreateAgendaPage(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, spaceKey: "DOCS" }).catch(
      (e: unknown) => e,
    );
    expect(exists).toMatchObject({ key: "meetings.agendaExists" });
  });

  it("has an English and a Japanese message for every meetings error key", () => {
    const keys = Object.keys(en.errors.meetings);
    expect(keys.length).toBeGreaterThan(0);
    expect(Object.keys(ja.errors.meetings).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(ja.errors.meetings[key as keyof typeof ja.errors.meetings]).not.toBe("");
      expect(ja.errors.meetings[key as keyof typeof ja.errors.meetings]).not.toBe(
        en.errors.meetings[key as keyof typeof en.errors.meetings],
      );
    }
  });

  it("keeps a committed meeting and its agenda page when the read-back after create fails", async () => {
    const s = await setup();
    await docSpace(s);
    await expect(
      createMeeting(
        s.ownerCtx,
        s.workspace.id,
        { projectKey: "ENG", spaceKey: "DOCS", title: "Read-back fails", meetingDate: "2026-12-16", attendeeIds: [s.member.id] },
        "en",
        {
          readBack: async () => {
            throw new Error("read-back failed");
          },
        },
      ),
    ).rejects.toThrow("read-back failed");

    // The meeting is there, still points at a live agenda page, and still has its attendees.
    const [created] = await listAll(s.ownerCtx, s.workspace.id);
    expect(created).toMatchObject({ title: "Read-back fails", agendaState: "ok" });
    expect(created?.attendees.map((a) => a.id)).toEqual([s.member.id]);
    const { db } = await import("@/db/index");
    const { pages } = await import("@/db/schema/wiki");
    const rows = await db.select({ archivedAt: pages.archivedAt }).from(pages);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.archivedAt).toBeNull();
  });

  it("tells the caller when the agenda page could not follow a rename", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);

    // Editors of the page: in step.
    const synced = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, title: "Renamed by owner" });
    expect(synced.agendaSynced).toBe(true);

    // A member who can edit tickets but only view the space: the meeting renames, the page cannot.
    const { db } = await import("@/db/index");
    const { spaces } = await import("@/db/schema/wiki");
    const { eq } = await import("drizzle-orm");
    await db.update(spaces).set({ defaultAccess: "view" }).where(eq(spaces.key, "DOCS"));
    const blocked = await updateMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id, title: "Renamed by member" });
    expect(blocked.title).toBe("Renamed by member");
    expect(blocked.agenda?.title).toBe("Renamed by owner");
    expect(blocked.agendaSynced).toBe(false);

    // Edits that do not touch the title or date have nothing to sync.
    const outcomesOnly = await updateMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id, outcomes: "Done" });
    expect(outcomesOnly.agendaSynced).toBe(true);
  });

  it("treats an edited date paragraph as left alone, not as a sync failure", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const pageId = meeting.agenda?.pageId;
    if (!pageId) throw new Error("agenda missing");
    const { db } = await import("@/db/index");
    const { pageVersions } = await import("@/db/schema/wiki");
    const { eq } = await import("drizzle-orm");
    await db
      .update(pageVersions)
      .set({ contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hand-written intro" }] }] } })
      .where(eq(pageVersions.pageId, pageId));
    const moved = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, meetingDate: "2026-12-30" });
    expect(moved.meetingDate).toBe("2026-12-30");
    expect(moved.agendaSynced).toBe(true);
  });

  it("keeps outcomes out of the agenda skeleton: the meeting field is the only place they live", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const pageId = meeting.agenda?.pageId;
    if (!pageId) throw new Error("agenda missing");
    const { db } = await import("@/db/index");
    const { pageVersions } = await import("@/db/schema/wiki");
    const { eq } = await import("drizzle-orm");
    const [version] = await db.select({ contentJson: pageVersions.contentJson }).from(pageVersions).where(eq(pageVersions.pageId, pageId));
    const text = JSON.stringify(version?.contentJson);
    expect(text).toContain("Agenda");
    expect(text).toContain("Notes");
    expect(text).not.toContain("Outcomes");
  });

  it("lets any workspace member change a meeting, whatever their project role", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    // The owner created it; a plain member (not the creator) may still reschedule and edit.
    const moved = await updateMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id, meetingDate: "2026-12-19", outcomes: "ok" });
    expect(moved).toMatchObject({ meetingDate: "2026-12-19", outcomes: "ok" });
    // A project viewer is a workspace member, so the meeting checks (which never pass a project) allow it.
    const viewerMoved = await updateMeeting(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, title: "Viewer edit" });
    expect(viewerMoved.title).toBe("Viewer edit");

    const { archivePage } = await import("@/lib/wiki/pages");
    await archivePage(s.ownerCtx, s.workspace.id, "DOCS", meeting.agenda?.pageId ?? "");
    const recreated = await recreateAgendaPage(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, spaceKey: "DOCS" });
    expect(recreated.agenda?.pageId).not.toBe(meeting.agenda?.pageId);
  });

  it("derives the meeting day from a timed start in the creator zone (idea F)", async () => {
    const s = await setup();
    await docSpace(s);
    const created = await createMeeting(
      s.ownerCtx,
      s.workspace.id,
      {
        projectKey: "ENG",
        spaceKey: "DOCS",
        title: "Timed sync",
        startsAt: "2026-12-16T01:00:00.000Z",
        durationMinutes: 45,
        location: "Room 4",
        videoUrl: "https://meet.example.com/abc",
        kind: "standup",
        attendeeIds: [],
      },
      "en",
      { timeZone: "America/New_York" },
    );
    expect(created.meetingDate).toBe("2026-12-15");
    expect(created.startsAt).toBe("2026-12-16T01:00:00.000Z");
    expect(created.kind).toBe("standup");
    expect(created.location).toBe("Room 4");
  });

  it("archives and restores meetings with the creator/lead gate (idea I)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    // A plain member who is not the creator cannot archive.
    await expect(archiveMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id })).rejects.toBeInstanceOf(ForbiddenError);
    const archived = await archiveMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id });
    expect(archived.archivedAt).not.toBeNull();
    const listed = await listMeetings(s.ownerCtx, s.workspace.id, { projectKey: "ENG", scope: "past", today: "2026-12-20" });
    expect(listed.items).toEqual([]);
    const withArchived = await listMeetings(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      scope: "past",
      today: "2026-12-20",
      includeArchived: true,
    });
    expect(withArchived.items.map((m) => m.id)).toContain(meeting.id);
    // Writes are refused while archived.
    await expect(updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, outcomes: "x" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const restored = await restoreMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id });
    expect(restored.archivedAt).toBeNull();
  });

  it("carries assignee and due date onto the converted ticket and reorders items (idea E)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const withItems = await addActionItem(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      label: "First",
      assigneeId: s.member.id,
      dueDate: "2026-12-20",
    });
    await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Second" });
    const first = withItems.actionItems[0];
    if (!first) throw new Error("item missing");
    expect(first.assignee).toEqual({ id: s.member.id, name: "Member", avatarUrl: null });
    expect(first.dueDate).toBe("2026-12-20");

    const moved = await moveActionItem(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: first.id,
      direction: "down",
    });
    expect(moved.actionItems.map((i) => i.label)).toEqual(["Second", "First"]);

    const converted = await createTicketFromActionItem(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: first.id,
    });
    const key = converted.actionItems.find((i) => i.id === first.id)?.ticket?.key;
    if (!key) throw new Error("converted ticket missing");
    const ticket = await getByKey(s.ownerCtx, s.workspace.id, key);
    expect(ticket.assignee?.id).toBe(s.member.id);
    expect(ticket.dueDate).toBe("2026-12-20");
    expect(ticket.meeting).toMatchObject({ id: meeting.id, title: "Sprint planning", archived: false });
    const { db } = await import("@/db/index");
    const { ticketEvents } = await import("@/db/schema/tickets");
    const { and, eq } = await import("drizzle-orm");
    const [created] = await db
      .select()
      .from(ticketEvents)
      .where(and(eq(ticketEvents.ticketId, ticket.id), eq(ticketEvents.type, "created")));
    expect(created?.payload).toMatchObject({ createdFromMeeting: meeting.id });
  });

  it("converts unassigned with a warning when the assignee lost access (idea E)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const withItem = await addActionItem(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      label: "Orphaned assignee",
      assigneeId: s.member.id,
    });
    const item = withItem.actionItems[0];
    if (!item) throw new Error("item missing");
    const { db } = await import("@/db/index");
    const { memberships } = await import("@/db/schema/workspaces");
    const { and, eq } = await import("drizzle-orm");
    await db.delete(memberships).where(and(eq(memberships.workspaceId, s.workspace.id), eq(memberships.userId, s.member.id)));

    const converted = await createTicketFromActionItem(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: item.id,
    });
    expect(converted.assigneeDropped).toBe(true);
    const key = converted.actionItems[0]?.ticket?.key;
    if (!key) throw new Error("converted ticket missing");
    expect((await getByKey(s.ownerCtx, s.workspace.id, key)).assignee).toBeNull();
  });

  it("notifies invited attendees and sends one deduped day-of reminder (idea G)", async () => {
    const s = await setup();
    await docSpace(s);
    await createOne(s); // attendees: [member]
    const { db } = await import("@/db/index");
    const { notifications } = await import("@/db/schema/notifications");
    const { and, eq } = await import("drizzle-orm");
    const invites = await db
      .select({ type: notifications.type })
      .from(notifications)
      .where(and(eq(notifications.userId, s.member.id), eq(notifications.type, "meeting_invited")));
    expect(invites).toHaveLength(1);
    const ownerNotifs = await db.select({ id: notifications.id }).from(notifications).where(eq(notifications.userId, s.owner.id));
    expect(ownerNotifs).toEqual([]);

    const { scanMeetingReminders } = await import("@/lib/meetings/notify");
    const soon = await createMeeting(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      spaceKey: "DOCS",
      title: "Soon",
      startsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      attendeeIds: [s.member.id],
    });
    const first = await scanMeetingReminders(new Date());
    const remindersAfterFirst = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, s.member.id), eq(notifications.type, "meeting_reminder")));
    const second = await scanMeetingReminders(new Date());
    expect(first.notified).toBeGreaterThanOrEqual(1);
    expect(second.notified).toBe(0);
    const reminders = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, s.member.id), eq(notifications.type, "meeting_reminder")));
    // The all-day meeting from createOne is also due today in this environment;
    // what matters is the second scan adds nothing (dedupe).
    expect(reminders).toHaveLength(remindersAfterFirst.length);
    expect(reminders.length).toBeGreaterThanOrEqual(1);
    void soon;
  });

  it("surfaces meetings in calendar range, personal feed and search (ideas B and C)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, outcomes: "Ship the giraffe feature" });

    const inRange = await listMeetingsInRange(s.ownerCtx, s.workspace.id, "2026-12-01", "2026-12-31", { projectKey: "ENG" });
    expect(inRange.map((m) => m.id)).toContain(meeting.id);

    const feed = await buildFeedEvents(s.memberCtx, "2026-12-16");
    expect(feed.some((e) => e.uid === `meeting-${meeting.id}@agile`)).toBe(true);

    const hits = await globalSearch(s.memberCtx, s.workspace.id, { q: "giraffe" });
    expect(hits.meetings.map((m) => m.id)).toContain(meeting.id);
    const byTitle = await globalSearch(s.memberCtx, s.workspace.id, { q: "Sprint planning" });
    expect(byTitle.meetings.map((m) => m.id)).toContain(meeting.id);
  });

  it("emits meeting.created to webhook subscriptions (idea C)", async () => {
    const s = await setup();
    await docSpace(s);
    const { db } = await import("@/db/index");
    const { webhookDeliveries, webhookSubscriptions } = await import("@/db/schema/api");
    const { eq } = await import("drizzle-orm");
    await db.insert(webhookSubscriptions).values({
      workspaceId: s.workspace.id,
      url: "https://hooks.example.com/meetings",
      events: ["meeting.created"],
      secret: encryptSecret("signing-secret"),
      createdBy: s.owner.id,
    });
    const meeting = await createOne(s);
    const deliveries = await db
      .select({ event: webhookDeliveries.event, payload: webhookDeliveries.payload })
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.workspaceId, s.workspace.id));
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({ event: "meeting.created" });
    expect(deliveries[0]?.payload).toMatchObject({ meetingId: meeting.id, title: "Sprint planning" });
  });

  it("stores action-item ranks with the byte-wise C collation, like every other rank column", async () => {
    const { db } = await import("@/db/index");
    const result = await db.execute(
      sql`select collation_name from information_schema.columns where table_name = 'meeting_action_items' and column_name = 'rank'`,
    );
    const rows = (result as unknown as { rows: { collation_name: string | null }[] }).rows;
    expect(rows[0]?.collation_name).toBe("C");
  });

  it("derives the day from the start time even when the form still sends the old date (idea F)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s); // all-day, 2026-12-16
    const updated = await updateMeeting(
      s.ownerCtx,
      s.workspace.id,
      { meetingId: meeting.id, meetingDate: "2026-12-16", startsAt: "2026-12-20T10:00:00.000Z" },
      { timeZone: "UTC" },
    );
    expect(updated.meetingDate).toBe("2026-12-20");
    expect(updated.startsAt).toBe("2026-12-20T10:00:00.000Z");
  });

  it("does not send a second 'rescheduled' to someone invited in the same save, and re-arms reminders on reschedule (idea G)", async () => {
    const s = await setup();
    await docSpace(s);
    const extra = await createUser({ name: "Extra" });
    await createMembership({ workspaceId: s.workspace.id, userId: extra.id, role: "member" });
    const meeting = await createOne(s); // attendees: [member]
    const { db } = await import("@/db/index");
    const { meetingReminders } = await import("@/db/schema/meetings");
    const { notifications } = await import("@/db/schema/notifications");
    const { and, eq } = await import("drizzle-orm");
    await db.insert(meetingReminders).values({ meetingId: meeting.id, userId: s.member.id });

    await updateMeeting(
      s.ownerCtx,
      s.workspace.id,
      { meetingId: meeting.id, attendeeIds: [s.member.id, extra.id], startsAt: "2026-12-18T09:00:00.000Z" },
      { timeZone: "UTC" },
    );
    const count = async (userId: string, type: "meeting_invited" | "meeting_rescheduled") =>
      (
        await db
          .select({ id: notifications.id })
          .from(notifications)
          .where(and(eq(notifications.userId, userId), eq(notifications.type, type)))
      ).length;
    expect(await count(extra.id, "meeting_invited")).toBe(1);
    expect(await count(extra.id, "meeting_rescheduled")).toBe(0);
    expect(await count(s.member.id, "meeting_rescheduled")).toBe(1);
    expect(await db.select().from(meetingReminders).where(eq(meetingReminders.meetingId, meeting.id))).toEqual([]);
  });

  it("shows a meeting tagged to a restricted project to every workspace member: invite, feed entry, search hit", async () => {
    const s = await setup();
    await docSpace(s);
    const insider = await createUser({ name: "Insider" });
    await createMembership({ workspaceId: s.workspace.id, userId: insider.id, role: "member" });
    const { db } = await import("@/db/index");
    const { projectMembers } = await import("@/db/schema/projects");
    const { notifications } = await import("@/db/schema/notifications");
    const { eq } = await import("drizzle-orm");
    const { loadCtxForUser } = await import("@/lib/permissions/ctx");
    await db.insert(projectMembers).values({ projectId: s.project.id, userId: insider.id, role: "member" });

    const meeting = await createMeeting(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      spaceKey: "DOCS",
      title: "Restricted giraffe sync",
      meetingDate: "2026-12-16",
      attendeeIds: [s.member.id, insider.id],
    });
    const notified = async (userId: string) =>
      (await db.select({ type: notifications.type }).from(notifications).where(eq(notifications.userId, userId))).map((n) => n.type);
    // The project tag is never an access boundary: both attendees are workspace members.
    expect(await notified(s.member.id)).toEqual(["meeting_invited"]);
    expect(await notified(insider.id)).toEqual(["meeting_invited"]);

    for (const userId of [s.member.id, insider.id]) {
      const ctx = await loadCtxForUser(userId);
      const feed = await buildFeedEvents(ctx, "2026-12-16");
      expect(feed.some((e) => e.uid === `meeting-${meeting.id}@agile`)).toBe(true);
      const hits = await globalSearch(ctx, s.workspace.id, { q: "giraffe" });
      expect(hits.meetings.map((m) => m.id)).toEqual([meeting.id]);
    }
  });

  it("surfaces a meeting with no project in search, the personal feed and invites (phase 3)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "Untagged giraffe all-hands",
      meetingDate: "2026-12-16",
      attendeeIds: [s.member.id],
    });
    expect(meeting.projectKey).toBeNull();

    const feed = await buildFeedEvents(s.memberCtx, "2026-12-16");
    const entry = feed.find((e) => e.uid === `meeting-${meeting.id}@agile`);
    expect(entry?.url).toContain(`/meetings/${meeting.id}`);

    const hits = await globalSearch(s.memberCtx, s.workspace.id, { q: "giraffe" });
    expect(hits.meetings).toEqual([expect.objectContaining({ id: meeting.id, projectKey: null, projectName: null })]);
    // A project filter is a tag filter: it leaves untagged meetings out.
    const filtered = await globalSearch(s.memberCtx, s.workspace.id, { q: "giraffe", filters: { project: "ENG" } });
    expect(filtered.meetings).toEqual([]);

    const { db } = await import("@/db/index");
    const { notifications } = await import("@/db/schema/notifications");
    const { eq } = await import("drizzle-orm");
    const rows = await db.select({ type: notifications.type }).from(notifications).where(eq(notifications.userId, s.member.id));
    expect(rows.map((row) => row.type)).toEqual(["meeting_invited"]);
  });

  it("never leaks another workspace's meetings into search, the feed or the list (phase 3)", async () => {
    const s = await setup();
    await docSpace(s);
    const mine = await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "Mine giraffe",
      meetingDate: "2026-12-16",
      attendeeIds: [s.owner.id],
    });
    const outsider = await createUser({ name: "Outsider" });
    const other = await createWorkspace({ ownerId: outsider.id, slug: "other" });
    const otherCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map([[other.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await createSpace(otherCtx, other.id, { key: "DOCS", name: "Docs" });
    const theirs = await createMeeting(otherCtx, other.id, {
      spaceKey: "DOCS",
      title: "Theirs giraffe",
      meetingDate: "2026-12-16",
      attendeeIds: [outsider.id],
    });

    const ids = (r: Awaited<ReturnType<typeof globalSearch>>) => r.meetings.map((m) => m.id);
    expect(ids(await globalSearch(s.ownerCtx, s.workspace.id, { q: "giraffe" }))).toEqual([mine.id]);
    expect(ids(await globalSearch(otherCtx, other.id, { q: "giraffe" }))).toEqual([theirs.id]);
    await expect(globalSearch(s.ownerCtx, other.id, { q: "giraffe" })).rejects.toThrow();

    const uids = (events: Awaited<ReturnType<typeof buildFeedEvents>>) => events.map((e) => e.uid);
    expect(uids(await buildFeedEvents(s.ownerCtx, "2026-12-16"))).toEqual([`meeting-${mine.id}@agile`]);
    expect(uids(await buildFeedEvents(otherCtx, "2026-12-16"))).toEqual([`meeting-${theirs.id}@agile`]);

    const listed = await listMeetings(s.ownerCtx, s.workspace.id, { scope: "upcoming", today: LONG_AGO, limit: 100 });
    expect(listed.items.map((m) => m.id)).toEqual([mine.id]);
  });

  it("reminds all-day attendees from 08:00 in their own timezone, organiser included, exactly once (idea G)", async () => {
    const s = await setup();
    await docSpace(s);
    const { db } = await import("@/db/index");
    const { userSettings } = await import("@/db/schema/identity");
    const { notifications } = await import("@/db/schema/notifications");
    const { eq } = await import("drizzle-orm");
    const { scanMeetingReminders } = await import("@/lib/meetings/notify");
    await db.insert(userSettings).values({ userId: s.member.id, timezone: "Asia/Tokyo" });
    await createMeeting(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      spaceKey: "DOCS",
      title: "All-hands",
      meetingDate: "2026-12-16",
      attendeeIds: [s.member.id, s.owner.id],
    });
    const reminders = async (userId: string) =>
      (await db.select({ type: notifications.type }).from(notifications).where(eq(notifications.userId, userId))).filter(
        (n) => n.type === "meeting_reminder",
      ).length;

    // 07:37 on the 16th in Tokyo, still the 15th in UTC: nobody yet.
    expect((await scanMeetingReminders(new Date("2026-12-15T22:37:00Z"))).notified).toBe(0);
    // 08:37 in Tokyo: the Tokyo attendee only.
    expect((await scanMeetingReminders(new Date("2026-12-15T23:37:00Z"))).notified).toBe(1);
    expect(await reminders(s.member.id)).toBe(1);
    expect(await reminders(s.owner.id)).toBe(0);
    // 08:37 in UTC on the 16th: the organiser, who is an attendee too; the Tokyo attendee is not reminded twice.
    expect((await scanMeetingReminders(new Date("2026-12-16T08:37:00Z"))).notified).toBe(1);
    expect(await reminders(s.owner.id)).toBe(1);
    expect((await scanMeetingReminders(new Date("2026-12-16T09:37:00Z"))).notified).toBe(0);
    expect(await reminders(s.member.id)).toBe(1);
  });
  describe("drag-and-drop reorder (idea E)", () => {
    async function threeItems(s: S) {
      const meeting = await createOne(s);
      await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "A" });
      await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "B" });
      const withC = await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "C" });
      const id = (label: string) => withC.actionItems.find((i) => i.label === label)?.id as string;
      return { meeting, a: id("A"), b: id("B"), c: id("C") };
    }
    const labels = (view: { actionItems: { label: string }[] }) => view.actionItems.map((i) => i.label);

    it("places an item above (beforeId) or below (afterId) a neighbour and rewrites only its own rank", async () => {
      const s = await setup();
      await docSpace(s);
      const { meeting, a, b, c } = await threeItems(s);
      const before = await getMeeting(s.ownerCtx, s.workspace.id, meeting.id);
      const rankOf = (view: typeof before, id: string) => view.actionItems.find((i) => i.id === id)?.rank;

      const toTop = await reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: c, beforeId: a });
      expect(labels(toTop)).toEqual(["C", "A", "B"]);
      expect(rankOf(toTop, a)).toBe(rankOf(before, a));
      expect(rankOf(toTop, b)).toBe(rankOf(before, b));

      const toEnd = await reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: c, afterId: b });
      expect(labels(toEnd)).toEqual(["A", "B", "C"]);

      const middle = await reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a, afterId: b });
      expect(labels(middle)).toEqual(["B", "A", "C"]);
    });

    it("keeps converted items where they are, but lets open items be dropped next to them", async () => {
      const s = await setup();
      await docSpace(s);
      const { meeting, a, b, c } = await threeItems(s);
      await createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: b });
      await expect(
        reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: b, beforeId: a }),
      ).rejects.toMatchObject({ key: "meetings.actionItemConverted" });
      const moved = await reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: c, beforeId: b });
      expect(labels(moved)).toEqual(["A", "C", "B"]);
    });

    it("rejects a missing, self or foreign neighbour, a missing/double target, and archived meetings", async () => {
      const s = await setup();
      await docSpace(s);
      const { meeting, a, b } = await threeItems(s);
      const other = await createMeeting(s.ownerCtx, s.workspace.id, {
        projectKey: "ENG",
        spaceKey: "DOCS",
        title: "Other",
        meetingDate: "2026-12-17",
        attendeeIds: [],
      });
      const foreign = (await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: other.id, label: "X" })).actionItems[0]?.id as string;

      await expect(
        reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a, beforeId: a }),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a, beforeId: foreign }),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a, beforeId: crypto.randomUUID() }),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a })).rejects.toBeInstanceOf(
        ValidationError,
      );
      await expect(
        reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a, beforeId: b, afterId: b }),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        reorderActionItem(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a, afterId: b }),
      ).resolves.toBeDefined();
      await archiveMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id });
      await expect(
        reorderActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: a, afterId: b }),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });

  it("refuses a day-only change on a timed meeting instead of leaving the start on the old day (idea F, API callers)", async () => {
    const s = await setup();
    await docSpace(s);
    const timed = await createMeeting(
      s.ownerCtx,
      s.workspace.id,
      { projectKey: "ENG", spaceKey: "DOCS", title: "Timed", startsAt: "2026-12-16T10:00:00.000Z", attendeeIds: [] },
      "en",
      { timeZone: "UTC" },
    );
    await expect(updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: timed.id, meetingDate: "2026-12-20" })).rejects.toMatchObject({
      key: "meetings.dateNeedsStart",
    });
    // Unchanged day, new start, or an explicit switch to all-day are all fine.
    const same = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: timed.id, meetingDate: "2026-12-16", title: "Timed 2" });
    expect(same.startsAt).toBe("2026-12-16T10:00:00.000Z");
    const allDay = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: timed.id, meetingDate: "2026-12-20", startsAt: null });
    expect(allDay).toMatchObject({ meetingDate: "2026-12-20", startsAt: null });
    // An all-day meeting still takes a plain date change.
    const plain = await createOne(s);
    const moved = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: plain.id, meetingDate: "2026-12-22" });
    expect(moved.meetingDate).toBe("2026-12-22");
  });

  it("leaves meetings out of searches narrowed by ticket-only filters (idea C)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const ids = (r: Awaited<ReturnType<typeof globalSearch>>) => r.meetings.map((m) => m.id);
    expect(ids(await globalSearch(s.ownerCtx, s.workspace.id, { q: "Sprint" }))).toContain(meeting.id);
    expect(ids(await globalSearch(s.ownerCtx, s.workspace.id, { q: "Sprint", filters: { project: "ENG" } }))).toContain(meeting.id);
    expect(ids(await globalSearch(s.ownerCtx, s.workspace.id, { q: "Sprint", filters: { status: "done" } }))).toEqual([]);
    expect(ids(await globalSearch(s.ownerCtx, s.workspace.id, { q: "Sprint", filters: { assignee: s.owner.id } }))).toEqual([]);
    expect(ids(await globalSearch(s.ownerCtx, s.workspace.id, { q: "Sprint", filters: { type: "bug" } }))).toEqual([]);
    expect(ids(await globalSearch(s.ownerCtx, s.workspace.id, { q: "status:done Sprint" }))).toEqual([]);
  });
  it("folds a burst of reschedules into one unread inbox row, and starts a new row once it was read (idea G)", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s); // attendee: member
    const { db } = await import("@/db/index");
    const { notifications } = await import("@/db/schema/notifications");
    const { and, eq } = await import("drizzle-orm");
    const rows = () =>
      db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, s.member.id), eq(notifications.type, "meeting_rescheduled")));
    const move = (startsAt: string) => updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, startsAt }, { timeZone: "UTC" });

    await move("2026-12-18T09:00:00.000Z");
    await move("2026-12-19T09:00:00.000Z");
    await move("2026-12-20T09:00:00.000Z");
    const burst = await rows();
    expect(burst).toHaveLength(1);
    expect(burst[0]?.payload).toMatchObject({ meetingDate: "2026-12-20", startsAt: "2026-12-20T09:00:00.000Z" });

    // Once read, the next change is news again.
    await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(eq(notifications.id, burst[0]?.id as string));
    await move("2026-12-21T09:00:00.000Z");
    expect(await rows()).toHaveLength(2);

    // Outside the window a still-unread row is not reused either.
    await db
      .update(notifications)
      .set({ createdAt: new Date(Date.now() - 60 * 60_000) })
      .where(eq(notifications.userId, s.member.id));
    await move("2026-12-22T09:00:00.000Z");
    expect(await rows()).toHaveLength(3);
  });
});
