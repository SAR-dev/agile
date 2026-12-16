import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { listIssues } from "@/lib/issues/read-model";
import { addActionItem, createIssueFromActionItem, createMeeting, getMeeting, listMeetings, updateMeeting } from "@/lib/meetings/service";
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
    const listed = await listMeetings(s.memberCtx, s.workspace.id, "ENG");
    expect(listed[0]?.agenda).toBeNull();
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
  });
});
