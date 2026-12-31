import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { comments } from "@/db/schema/comments";
import { meetingActionItems } from "@/db/schema/meetings";
import { projectComponents, projectReleases } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { ticketChecklistItems, ticketEvents, ticketLinks, tickets, ticketWatchers } from "@/db/schema/tickets";
import { createMeeting } from "@/lib/meetings/service";
import type { Ctx } from "@/lib/permissions/can";
import { EVENT_WINDOW } from "@/lib/tickets/event-refs";
import { getByKey, listEvents, listEventsPage } from "@/lib/tickets/read-model-detail";
import { createSpace } from "@/lib/wiki/spaces";
import { resetTestDb, testDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const at = "2026-12-20T09:00:00.000Z";

async function setup() {
  const owner = await createUser({ name: "Ada Owner" });
  const member = await createUser({ name: "Mo Member" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const secretProject = await createProject({ workspaceId: workspace.id, key: "SEC" });
  await restrictProject(secretProject.id);
  await testDb.insert(projectMembers).values({ projectId: secretProject.id, userId: owner.id, role: "lead" });
  const ctx = (user: typeof owner, role: "owner" | "member"): Ctx => ({
    userId: user.id,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return { owner, member, workspace, project, secretProject, ownerCtx: ctx(owner, "owner"), memberCtx: ctx(member, "member") };
}

import { projectMembers } from "@/db/schema/projects";

beforeEach(async () => {
  await resetTestDb();
});

describe("read-model-detail", () => {
  it("assembles children, links, watchers, checklist, meeting provenance and named events", async () => {
    const s = await setup();
    const parent = await createTicket({ projectId: s.project.id, title: "Parent", type: "epic" });
    const main = await createTicket({
      projectId: s.project.id,
      title: "Main ticket",
      parentId: parent.id,
      assigneeId: s.member.id,
      dueDate: "2026-12-31",
      startDate: "2026-12-01",
    });
    await testDb.update(tickets).set({ descriptionText: "A description" }).where(eq(tickets.id, main.id));
    const child = await createTicket({ projectId: s.project.id, title: "Child", parentId: main.id, type: "subtask" });
    const linked = await createTicket({ projectId: s.project.id, title: "Linked" });
    const secret = await createTicket({ projectId: s.secretProject.id, title: "Secret link" });
    const [relatesFrom, relatesTo] = [main.id, linked.id].sort();
    await testDb.insert(ticketLinks).values([
      { sourceTicketId: main.id, targetTicketId: linked.id, type: "blocks", createdBy: s.owner.id },
      { sourceTicketId: relatesFrom, targetTicketId: relatesTo, type: "relates", createdBy: s.owner.id },
      { sourceTicketId: main.id, targetTicketId: secret.id, type: "duplicates", createdBy: s.owner.id },
    ]);
    await testDb.insert(ticketWatchers).values({ ticketId: main.id, userId: s.member.id, reason: "assignee" });
    await testDb.insert(ticketChecklistItems).values({ ticketId: main.id, label: "Ship it", done: true, rank: "a0" });
    const [sprint] = await testDb.insert(sprints).values({ projectId: s.project.id, name: "Sprint 1", state: "planned" }).returning();
    const [release] = await testDb.insert(projectReleases).values({ projectId: s.project.id, name: "v1" }).returning();
    const [component] = await testDb.insert(projectComponents).values({ projectId: s.project.id, name: "API" }).returning();
    await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    const meeting = await createMeeting(s.ownerCtx, s.workspace.id, {
      spaceKey: "DOCS",
      title: "Kickoff",
      meetingDate: "2026-12-20",
      attendeeIds: [s.owner.id],
    });
    await testDb.insert(meetingActionItems).values({ meetingId: meeting.id, label: "Follow up", rank: "a0", ticketId: main.id });
    const [ticketComment] = await testDb
      .insert(comments)
      .values({ ticketId: main.id, authorId: s.owner.id, bodyJson: {}, bodyText: "A comment excerpt", createdAt: new Date(at) })
      .returning();
    await testDb.insert(ticketEvents).values([
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "field_changed",
        payload: { field: "assigneeId", from: null, to: s.member.id },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "field_changed",
        payload: { field: "sprintId", from: null, to: sprint?.id },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "field_changed",
        payload: { field: "releaseId", from: null, to: release?.id },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "field_changed",
        payload: { field: "componentId", from: null, to: component?.id },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "field_changed",
        payload: { field: "parentId", from: null, to: parent.id },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "label_added",
        payload: { labelId: "44444444-4444-4444-8444-444444444444" },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "comment_resolved",
        payload: { commentId: ticketComment?.id },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "comment_resolved",
        payload: { commentId: "33333333-3333-4333-8333-333333333333" },
        createdAt: new Date(at),
      },
      {
        ticketId: main.id,
        actorId: s.owner.id,
        type: "field_changed",
        payload: { field: "deleted", from: false, to: true },
        createdAt: new Date(at),
      },
    ]);

    const ownerView = await getByKey(s.ownerCtx, s.workspace.id, `ENG-${main.number}`);
    expect(ownerView.parentKey).toBe(`ENG-${parent.number}`);
    expect(ownerView.description).toBe("A description");
    expect(ownerView.dueDate).toBe("2026-12-31");
    expect(ownerView.startDate).toBe("2026-12-01");
    expect(ownerView.meeting).toMatchObject({ title: "Kickoff", archived: false });
    expect(ownerView.watching).toBe(false);
    expect(ownerView.watchers.map((watcher) => watcher.reason)).toContain("assignee");
    expect(ownerView.checklist).toMatchObject([{ label: "Ship it", done: true }]);
    expect(ownerView.children.map((entry) => entry.id)).toEqual([child.id]);
    expect(ownerView.linked.map((entry) => entry.ticket.id).sort()).toEqual([linked.id, linked.id, secret.id].sort());
    expect(ownerView.linked.map((entry) => entry.type).sort()).toEqual(["blocks", "duplicates", "relates to"]);
    const names = ownerView.events.flatMap((event) => Object.values(event.names ?? {}));
    expect(names).toEqual(expect.arrayContaining(["Mo Member", "Sprint 1", "v1", "API", `ENG-${parent.number}`, "A comment excerpt"]));
    expect(ownerView.events.some((event) => event.type === "deleted")).toBe(true);

    // A member cannot see the restricted project's linked ticket, nor its name in events.
    const memberView = await getByKey(s.memberCtx, s.workspace.id, `ENG-${main.number}`);
    expect(memberView.linked.map((entry) => entry.ticket.id)).not.toContain(secret.id);
    expect((await listEvents(s.ownerCtx, s.workspace.id, `ENG-${main.number}`)).length).toBe(9);
  });

  it("pages activity older than a given event and reports hasMore", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, title: "Busy ticket" });
    const rows = Array.from({ length: EVENT_WINDOW + 2 }, (_, index) => ({
      ticketId: ticket.id,
      actorId: s.owner.id,
      type: "created" as const,
      payload: { index },
      createdAt: new Date(Date.parse(at) + index * 1000),
    }));
    await testDb.insert(ticketEvents).values(rows);
    const all = await listEvents(s.ownerCtx, s.workspace.id, `ENG-${ticket.number}`);
    expect(all).toHaveLength(EVENT_WINDOW);
    const before = all.at(-1)?.id;
    if (!before) throw new Error("Missing event id");
    // Events older than the 200th are the remaining two; a page is capped at 100 with hasMore.
    const older = await listEventsPage(s.ownerCtx, s.workspace.id, `ENG-${ticket.number}`, before);
    expect(older.events).toHaveLength(2);
    expect(older.hasMore).toBe(false);
    const paged = await listEventsPage(s.ownerCtx, s.workspace.id, `ENG-${ticket.number}`, all[0]!.id);
    expect(paged.events).toHaveLength(100);
    expect(paged.hasMore).toBe(true);
  });
});
