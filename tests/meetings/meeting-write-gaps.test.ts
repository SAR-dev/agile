import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import {
  addActionItem,
  archiveMeeting,
  createMeeting,
  createTicketFromActionItem,
  getMeeting,
  restoreMeeting,
  updateMeeting,
} from "@/lib/meetings/service";
import type { Ctx, ProjectRole } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => ({ db: (await import("../factories/test-db")).testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const other = await createUser({ name: "Other" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: other.id, role: "member" });
  const eng = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ops = await createProject({ workspaceId: workspace.id, key: "OPS" });
  await createSpace(
    { userId: owner.id, memberships: new Map([[workspace.id, "owner"]]), projectRoles: new Map(), restrictedProjects: new Set() },
    workspace.id,
    { key: "DOCS", name: "Docs" },
  );
  const ctxFor = (user: typeof owner, role: "owner" | "member" = "member", projectRole?: ProjectRole): Ctx => ({
    userId: user.id,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: projectRole ? new Map([[eng.id, projectRole]]) : new Map(),
    restrictedProjects: projectRole ? new Set([eng.id]) : new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    other,
    workspace,
    eng,
    ops,
    ownerCtx: ctxFor(owner, "owner"),
    memberCtx: ctxFor(member),
    otherCtx: ctxFor(other),
  };
}

const makeMeeting = (ctx: Ctx, workspaceId: string, projectKey: string | null) =>
  createMeeting(ctx, workspaceId, { spaceKey: "DOCS", projectKey, title: "Weekly sync", meetingDate: "2026-12-29", attendeeIds: [] });

beforeEach(async () => {
  await resetTestDb();
});

describe("meeting write gaps", () => {
  it("retags a meeting to another visible project, ignores the same key and clears the tag with null", async () => {
    const s = await setup();
    const meeting = await makeMeeting(s.ownerCtx, s.workspace.id, "ENG");
    expect(meeting.projectKey).toBe("ENG");
    expect((await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, projectKey: "ENG" })).projectKey).toBe("ENG");
    expect((await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, projectKey: "OPS" })).projectKey).toBe("OPS");
    const cleared = await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, projectKey: null });
    expect(cleared.projectKey).toBeNull();
    expect((await getMeeting(s.ownerCtx, s.workspace.id, meeting.id)).projectName).toBeNull();
  });

  it("refuses to tag a meeting with a restricted project the caller cannot see", async () => {
    const s = await setup();
    await restrictProject(s.ops.id);
    const meeting = await makeMeeting(s.ownerCtx, s.workspace.id, "ENG");
    await expect(
      updateMeeting(await loadCtxForUser(s.member.id), s.workspace.id, { meetingId: meeting.id, projectKey: "OPS" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await updateMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, projectKey: "OPS" })).projectKey).toBe("OPS");
  });

  it("lets a non-owner creator archive and restore their own meeting, and ignores repeats", async () => {
    const s = await setup();
    const meeting = await makeMeeting(s.memberCtx, s.workspace.id, "ENG");
    const archived = await archiveMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id });
    expect(archived.archivedAt).toBeTruthy();
    const archivedAt = archived.archivedAt;
    expect((await archiveMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id })).archivedAt).toBe(archivedAt);
    expect((await restoreMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id })).archivedAt).toBeNull();
    expect((await restoreMeeting(s.memberCtx, s.workspace.id, { meetingId: meeting.id })).archivedAt).toBeNull();
    await expect(archiveMeeting(s.otherCtx, s.workspace.id, { meetingId: meeting.id })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("converts an action item of an untagged meeting using an explicit projectKey, or reports projectRequired", async () => {
    const s = await setup();
    const meeting = await makeMeeting(s.ownerCtx, s.workspace.id, null);
    const withItem = await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Draft notes" });
    const item = withItem.actionItems[0]!;
    await expect(
      createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id }),
    ).rejects.toMatchObject({ key: "meetings.projectRequired" });
    const converted = await createTicketFromActionItem(s.ownerCtx, s.workspace.id, {
      meetingId: meeting.id,
      actionItemId: item.id,
      projectKey: "OPS",
    });
    expect(converted.actionItems[0]?.ticket?.key).toMatch(/^OPS-\d+$/);
  });

  it("refuses action-item conversion on an archived meeting", async () => {
    const s = await setup();
    const meeting = await makeMeeting(s.ownerCtx, s.workspace.id, "ENG");
    const withItem = await addActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, label: "Draft notes" });
    const item = withItem.actionItems[0]!;
    await archiveMeeting(s.ownerCtx, s.workspace.id, { meetingId: meeting.id });
    await expect(
      createTicketFromActionItem(s.ownerCtx, s.workspace.id, { meetingId: meeting.id, actionItemId: item.id }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
