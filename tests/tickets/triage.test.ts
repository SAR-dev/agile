import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { updateSettings } from "@/lib/projects/service";
import { create } from "@/lib/tickets/create";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import { acceptTriage, declineTriage, listTriageQueue, mergeTriageDuplicate, snoozeTriage } from "@/lib/tickets/triage";
import { update } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup(triageEnabled = true) {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const apiCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
    apiTokenId: "token-1",
    apiWorkspaceId: workspace.id,
    apiScopes: ["write"],
  };
  if (triageEnabled) {
    await updateSettings(ownerCtx, workspace.id, "ENG", {
      triageEnabled: true,
      triageAssigneeIds: [member.id, owner.id],
    });
  }
  return { owner, member, workspace, project, ownerCtx, apiCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("triage intake (B1)", () => {
  it("API-created tickets land in triage with rotating assignees; UI creations do not", async () => {
    const s = await setup();
    const first = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title: "Incoming one", type: "task" });
    const second = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title: "Incoming two", type: "task" });
    const third = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title: "Incoming three", type: "task" });
    expect([first.inTriage, second.inTriage, third.inTriage]).toEqual([true, true, true]);
    expect([first.assignee?.id, second.assignee?.id, third.assignee?.id]).toEqual([s.member.id, s.owner.id, s.member.id]);

    const manual = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Manual", type: "task" });
    expect(manual.inTriage).toBe(false);

    const queue = await listTriageQueue(s.ownerCtx, s.workspace.id, "ENG");
    expect(queue.map((ticket) => ticket.id)).toEqual([first.id, second.id, third.id]);
  });

  it("keeps triage items out of regular lists until accepted", async () => {
    const s = await setup();
    const incoming = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title: "Incoming", type: "task" });
    const manual = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Manual", type: "task" });
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG")).map((ticket) => ticket.id)).toEqual([manual.id]);
    await acceptTriage(s.ownerCtx, s.workspace.id, incoming.key);
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG")).map((ticket) => ticket.id).sort()).toEqual(
      [incoming.id, manual.id].sort(),
    );
  });

  it("does not flag intake when triage is disabled", async () => {
    const s = await setup(false);
    const created = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title: "Straight in", type: "task" });
    expect(created.inTriage).toBe(false);
    expect(await listTriageQueue(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });

  it("validates triage assignees are workspace members in settings", async () => {
    const s = await setup(false);
    const outsider = await createUser({ name: "Outsider" });
    await expect(
      updateSettings(s.ownerCtx, s.workspace.id, "ENG", { triageEnabled: true, triageAssigneeIds: [outsider.id] }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("triage actions (B1)", () => {
  async function queued(s: Awaited<ReturnType<typeof setup>>, title = "Queued") {
    return create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title, type: "task", priority: "high" });
  }

  it("accept clears the flag; required-priority projects reject medium priority", async () => {
    const s = await setup();
    const item = await queued(s);
    const accepted = await acceptTriage(s.ownerCtx, s.workspace.id, item.key);
    expect(accepted.inTriage).toBe(false);
    expect(accepted.triagedAt).toBeTruthy();
    await expect(acceptTriage(s.ownerCtx, s.workspace.id, item.key)).rejects.toThrow(/not in triage/i);

    await updateSettings(s.ownerCtx, s.workspace.id, "ENG", { triageRequirePriority: true });
    const medium = await create(s.apiCtx, s.workspace.id, { projectKey: "ENG", title: "Medium incoming", type: "task" });
    expect(medium.priority).toBe("medium");
    await expect(acceptTriage(s.ownerCtx, s.workspace.id, medium.key)).rejects.toBeInstanceOf(ValidationError);
    await update(s.ownerCtx, s.workspace.id, medium.key, { priority: "high" });
    expect((await acceptTriage(s.ownerCtx, s.workspace.id, medium.key)).inTriage).toBe(false);
  });

  function memberCtxFor(s: Awaited<ReturnType<typeof setup>>): Ctx {
    return {
      userId: s.member.id,
      memberships: new Map([[s.workspace.id, "member"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
  }

  it("a plain member cannot decline or merge someone else's ticket, even as triage assignee", async () => {
    const s = await setup();
    const item = await queued(s);
    const target = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Real ticket" });
    expect(item.assignee?.id).toBe(s.member.id);

    await expect(declineTriage(memberCtxFor(s), s.workspace.id, item.key)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mergeTriageDuplicate(memberCtxFor(s), s.workspace.id, item.key, `ENG-${target.number}`)).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    const [row] = await db.select().from(I).where(eq(I.id, item.id));
    expect(row?.deletedAt).toBeNull();
    expect(row?.inTriage).toBe(true);
    const { ticketLinks } = await import("@/db/schema/tickets");
    expect(await db.select().from(ticketLinks)).toEqual([]);
  });

  it("the reporter and a project lead can decline", async () => {
    const s = await setup();
    const own = await queued(s, "Own report");
    await db.update(I).set({ reporterId: s.member.id }).where(eq(I.id, own.id));
    await declineTriage(memberCtxFor(s), s.workspace.id, own.key);

    const other = await queued(s, "Someone else's");
    const leadCtx: Ctx = {
      ...memberCtxFor(s),
      projectRoles: new Map([[s.project.id, "lead"]]),
      restrictedProjects: new Set([s.project.id]),
    };
    await declineTriage(leadCtx, s.workspace.id, other.key);

    const rows = await db.select().from(I);
    expect(rows.every((row) => row.deletedAt !== null)).toBe(true);
  });

  it("decline archives the ticket", async () => {
    const s = await setup();
    const item = await queued(s);
    await declineTriage(s.ownerCtx, s.workspace.id, item.key);
    await expect(getByKey(s.ownerCtx, s.workspace.id, item.key)).rejects.toThrow(/not found/i);
    const [row] = await db.select().from(I).where(eq(I.id, item.id));
    expect(row?.deletedAt).not.toBeNull();
    expect(row?.inTriage).toBe(false);
  });

  it("merge links as duplicate of the target and archives the source", async () => {
    const s = await setup();
    const item = await queued(s, "Duplicate incoming");
    const target = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Real ticket" });

    const merged = await mergeTriageDuplicate(s.ownerCtx, s.workspace.id, item.key, `ENG-${target.number}`);
    expect(merged).toEqual({ sourceKey: item.key, targetKey: `ENG-${target.number}` });

    // The duplicates link row exists (source summaries vanish once archived).
    const { ticketLinks } = await import("@/db/schema/tickets");
    const links = await db.select().from(ticketLinks);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ type: "duplicates" });
    expect([links[0]?.sourceTicketId, links[0]?.targetTicketId].sort()).toEqual([item.id, target.id].sort());
    const [row] = await db.select().from(I).where(eq(I.id, item.id));
    expect(row?.deletedAt).not.toBeNull();
  });

  it("snoozes out of the queue and wakes on unsnooze", async () => {
    const s = await setup();
    const item = await queued(s);
    const until = new Date(Date.now() + 3_600_000).toISOString();
    const snoozed = await snoozeTriage(s.ownerCtx, s.workspace.id, item.key, until);
    expect(snoozed.triageSnoozedUntil).toBe(until);
    expect(await listTriageQueue(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
    expect((await listTriageQueue(s.ownerCtx, s.workspace.id, "ENG", { snoozed: true })).map((row) => row.id)).toEqual([item.id]);

    await snoozeTriage(s.ownerCtx, s.workspace.id, item.key, null);
    expect((await listTriageQueue(s.ownerCtx, s.workspace.id, "ENG")).map((row) => row.id)).toEqual([item.id]);
    await expect(snoozeTriage(s.ownerCtx, s.workspace.id, item.key, new Date(Date.now() - 1000).toISOString())).rejects.toThrow(/future/i);
  });

  it("rejects outsiders on queue reads and actions", async () => {
    const s = await setup();
    const item = await queued(s);
    const outsider = await createUser({ name: "Outsider" });
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listTriageQueue(outsiderCtx, s.workspace.id, "ENG")).rejects.toThrow(/not found/i);
    await expect(acceptTriage(outsiderCtx, s.workspace.id, item.key)).rejects.toThrow(/not found/i);
    expect((await getByKey(s.ownerCtx, s.workspace.id, item.key)).inTriage).toBe(true);
  });
});
