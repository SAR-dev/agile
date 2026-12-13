import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { issueEvents, worklogs } from "@/db/schema/issues";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addWorklog, deleteWorklog, listWorklogs } from "@/lib/issues/worklogs";
import type { Ctx } from "@/lib/permissions/can";
import { createIssue } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const issue = await createIssue({ projectId: project.id, reporterId: owner.id, title: "Timed issue", number: 1 });
  const other = await createIssue({ projectId: project.id, reporterId: owner.id, title: "Other issue", number: 2 });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    workspace,
    issueKey: `ENG-${issue.number}`,
    otherKey: `ENG-${other.number}`,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
  };
}

const DAY = "2026-12-08";

beforeEach(async () => {
  await resetTestDb();
});

describe("worklogs", () => {
  it("logs time, lists it newest first, and marks delete rights per viewer", async () => {
    const s = await setup();
    const added = await addWorklog(s.memberCtx, {
      workspaceId: s.workspace.id,
      key: s.issueKey,
      minutes: 90,
      startedOn: DAY,
      comment: "pairing",
    });
    expect(added).toMatchObject({ minutes: 90, startedOn: DAY, comment: "pairing", userName: "Member", canDelete: true });
    await addWorklog(s.ownerCtx, { workspaceId: s.workspace.id, key: s.issueKey, minutes: 30, startedOn: "2026-12-09", comment: "" });

    const memberView = await listWorklogs(s.memberCtx, s.workspace.id, s.issueKey);
    expect(memberView.map((w) => w.minutes)).toEqual([30, 90]);
    expect(memberView.find((w) => w.userName === "Member")?.canDelete).toBe(true);
    expect(memberView.find((w) => w.userName === "Owner")?.canDelete).toBe(false);

    const ownerView = await listWorklogs(s.ownerCtx, s.workspace.id, s.issueKey);
    expect(ownerView.every((w) => w.canDelete)).toBe(true);

    const events = await db.select().from(issueEvents).where(eq(issueEvents.type, "worklog_added"));
    expect(events).toHaveLength(2);
  });

  it("soft-deletes the author's own entry and records the removal", async () => {
    const s = await setup();
    const added = await addWorklog(s.memberCtx, { workspaceId: s.workspace.id, key: s.issueKey, minutes: 45, startedOn: DAY, comment: "" });

    expect(await deleteWorklog(s.memberCtx, s.workspace.id, s.issueKey, added.id)).toEqual({ id: added.id });
    expect(await listWorklogs(s.memberCtx, s.workspace.id, s.issueKey)).toEqual([]);
    const [row] = await db.select().from(worklogs).where(eq(worklogs.id, added.id));
    expect(row?.deletedAt).not.toBeNull();
    const events = await db.select().from(issueEvents).where(eq(issueEvents.type, "worklog_removed"));
    expect(events).toHaveLength(1);
  });

  it("forbids deleting another member's entry, but owners may", async () => {
    const s = await setup();
    const added = await addWorklog(s.memberCtx, { workspaceId: s.workspace.id, key: s.issueKey, minutes: 15, startedOn: DAY, comment: "" });
    const third = await createUser();
    const { createMembership } = await import("../factories/workspaces");
    await createMembership({ workspaceId: s.workspace.id, userId: third.id, role: "member" });
    const thirdCtx: Ctx = {
      userId: third.id,
      memberships: new Map([[s.workspace.id, "member"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(deleteWorklog(thirdCtx, s.workspace.id, s.issueKey, added.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteWorklog(s.ownerCtx, s.workspace.id, s.issueKey, added.id)).resolves.toEqual({ id: added.id });
  });

  it("rejects outsiders and cross-issue deletes as not found, writing nothing", async () => {
    const s = await setup();
    const added = await addWorklog(s.memberCtx, { workspaceId: s.workspace.id, key: s.issueKey, minutes: 15, startedOn: DAY, comment: "" });
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(listWorklogs(outsiderCtx, s.workspace.id, s.issueKey)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteWorklog(s.memberCtx, s.workspace.id, s.otherKey, added.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteWorklog(s.memberCtx, s.workspace.id, s.issueKey, crypto.randomUUID())).rejects.toBeInstanceOf(NotFoundError);
    const [row] = await db.select().from(worklogs).where(eq(worklogs.id, added.id));
    expect(row?.deletedAt).toBeNull();
  });

  it("rejects out-of-range minutes before touching the issue", async () => {
    const s = await setup();
    await expect(
      addWorklog(s.memberCtx, { workspaceId: s.workspace.id, key: s.issueKey, minutes: 0, startedOn: DAY, comment: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      addWorklog(s.memberCtx, { workspaceId: s.workspace.id, key: s.issueKey, minutes: 60001, startedOn: DAY, comment: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.select().from(worklogs)).toHaveLength(0);
  });
});
