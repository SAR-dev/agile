import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { listIssues } from "@/lib/issues/read-model";
import {
  addActionItem,
  createIssueFromActionItem,
  createMeeting,
  deleteActionItem,
  getMeeting,
  listMeetings,
  recreateAgendaPage,
  updateActionItem,
  updateMeeting,
} from "@/lib/meetings/service";
import type { Ctx, ProjectRole } from "@/lib/permissions/can";
import { createSpace } from "@/lib/wiki/spaces";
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
    expect(meeting.attendees).toEqual([{ id: s.member.id, name: "Member" }]);

    const listed = await listMeetings(s.memberCtx, s.workspace.id, "ENG");
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: meeting.id, meetingDate: "2026-12-16", actionItemCount: 0 });
  });

  it("converts an action item into a project issue exactly once", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const withItem = await addActionItem(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      label: "Draft migration notes",
    });
    const item = withItem.actionItems[0];
    expect(item?.issue).toBeNull();
    if (!item) throw new Error("action item missing");
    const itemId = item.id;

    const before = (await listIssues(s.ownerCtx, s.workspace.id, "ENG")).length;
    const converted = await createIssueFromActionItem(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: itemId,
    });
    const created = converted.actionItems[0]?.issue;
    expect(created).toMatchObject({ projectKey: "ENG", title: "Draft migration notes" });
    expect((await listIssues(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before + 1);

    // Second conversion is a no-op returning the same issue.
    const again = await createIssueFromActionItem(s.memberCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: itemId,
    });
    expect(again.actionItems[0]?.issue?.key).toBe(created?.key);
    expect((await listIssues(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before + 1);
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

  it("rejects viewers and outsiders without writing", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);

    await expect(
      createMeeting(s.viewerCtx, s.workspace.id, {
        projectKey: "ENG",
        spaceKey: "DOCS",
        title: "Nope",
        meetingDate: "2026-12-17",
        attendeeIds: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addActionItem(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, label: "Nope" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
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
    await expect(listMeetings(outsiderCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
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
    const listed = await listMeetings(s.memberCtx, s.workspace.id, "ENG");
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
    expect(await listMeetings(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
    // Validation runs before any page is created: no orphan agenda pages.
    const { db } = await import("@/db/index");
    const { pages } = await import("@/db/schema/wiki");
    expect(await db.select({ id: pages.id }).from(pages)).toEqual([]);
  });

  it("stamps exactly one issue under concurrent conversion attempts", async () => {
    const s = await setup();
    await docSpace(s);
    const meeting = await createOne(s);
    const withItem = await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Concurrent item" });
    const item = withItem.actionItems[0];
    if (!item) throw new Error("action item missing");

    const before = (await listIssues(s.ownerCtx, s.workspace.id, "ENG")).length;
    const [a, b] = await Promise.all([
      createIssueFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id }),
      createIssueFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id }),
    ]);
    expect(a.actionItems[0]?.issue?.key).toBe(b.actionItems[0]?.issue?.key);
    expect((await listIssues(s.ownerCtx, s.workspace.id, "ENG")).length).toBe(before + 1);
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
    expect(text).toContain("決定事項");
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

    // Once converted the item is the record of its issue: it can no longer change or disappear.
    await createIssueFromActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: typoId });
    await expect(
      updateActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: typoId, label: "Other" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(deleteActionItem(s.memberCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: typoId })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).actionItems[0]?.issue).not.toBeNull();
  });

  it("rejects action-item edits by viewers and for items of another meeting", async () => {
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

    await expect(
      updateActionItem(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id, label: "x" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteActionItem(s.viewerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    // The item belongs to `meeting`, so addressing it through `other` is a miss, not a write.
    await expect(deleteActionItem(s.ownerCtx, s.workspace.id, { meetingId: other.id, actionItemId: item.id })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).actionItems).toHaveLength(1);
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

    const list = await listMeetings(s.memberCtx, s.workspace.id, "ENG");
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
});
