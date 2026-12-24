import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ticketEvents, worklogs } from "@/db/schema/tickets";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { addWorklog, deleteWorklog, listWorklogs } from "@/lib/tickets/worklogs";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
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
  const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Timed ticket", number: 1 });
  const other = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Other ticket", number: 2 });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    workspace,
    ticketKey: `ENG-${ticket.number}`,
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
      key: s.ticketKey,
      minutes: 90,
      startedOn: DAY,
      comment: "pairing",
    });
    expect(added).toMatchObject({ minutes: 90, startedOn: DAY, comment: "pairing", userName: "Member", canDelete: true });
    await addWorklog(s.ownerCtx, { workspaceId: s.workspace.id, key: s.ticketKey, minutes: 30, startedOn: "2026-12-09", comment: "" });

    const memberView = await listWorklogs(s.memberCtx, s.workspace.id, s.ticketKey);
    expect(memberView.map((w) => w.minutes)).toEqual([30, 90]);
    expect(memberView.find((w) => w.userName === "Member")?.canDelete).toBe(true);
    expect(memberView.find((w) => w.userName === "Owner")?.canDelete).toBe(false);

    const ownerView = await listWorklogs(s.ownerCtx, s.workspace.id, s.ticketKey);
    expect(ownerView.every((w) => w.canDelete)).toBe(true);

    const events = await db.select().from(ticketEvents).where(eq(ticketEvents.type, "worklog_added"));
    expect(events).toHaveLength(2);
  });

  it("soft-deletes the author's own entry and records the removal", async () => {
    const s = await setup();
    const added = await addWorklog(s.memberCtx, {
      workspaceId: s.workspace.id,
      key: s.ticketKey,
      minutes: 45,
      startedOn: DAY,
      comment: "",
    });

    expect(await deleteWorklog(s.memberCtx, s.workspace.id, s.ticketKey, added.id)).toEqual({ id: added.id });
    expect(await listWorklogs(s.memberCtx, s.workspace.id, s.ticketKey)).toEqual([]);
    const [row] = await db.select().from(worklogs).where(eq(worklogs.id, added.id));
    expect(row?.deletedAt).not.toBeNull();
    const events = await db.select().from(ticketEvents).where(eq(ticketEvents.type, "worklog_removed"));
    expect(events).toHaveLength(1);
  });

  it("forbids deleting another member's entry, but owners may", async () => {
    const s = await setup();
    const added = await addWorklog(s.memberCtx, {
      workspaceId: s.workspace.id,
      key: s.ticketKey,
      minutes: 15,
      startedOn: DAY,
      comment: "",
    });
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

    await expect(deleteWorklog(thirdCtx, s.workspace.id, s.ticketKey, added.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteWorklog(s.ownerCtx, s.workspace.id, s.ticketKey, added.id)).resolves.toEqual({ id: added.id });
  });

  it("rejects outsiders and cross-ticket deletes as not found, writing nothing", async () => {
    const s = await setup();
    const added = await addWorklog(s.memberCtx, {
      workspaceId: s.workspace.id,
      key: s.ticketKey,
      minutes: 15,
      startedOn: DAY,
      comment: "",
    });
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(listWorklogs(outsiderCtx, s.workspace.id, s.ticketKey)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteWorklog(s.memberCtx, s.workspace.id, s.otherKey, added.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(deleteWorklog(s.memberCtx, s.workspace.id, s.ticketKey, crypto.randomUUID())).rejects.toBeInstanceOf(NotFoundError);
    const [row] = await db.select().from(worklogs).where(eq(worklogs.id, added.id));
    expect(row?.deletedAt).toBeNull();
  });

  it("rejects out-of-range minutes before touching the ticket", async () => {
    const s = await setup();
    await expect(
      addWorklog(s.memberCtx, { workspaceId: s.workspace.id, key: s.ticketKey, minutes: 0, startedOn: DAY, comment: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      addWorklog(s.memberCtx, { workspaceId: s.workspace.id, key: s.ticketKey, minutes: 60001, startedOn: DAY, comment: "" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.select().from(worklogs)).toHaveLength(0);
  });
});
