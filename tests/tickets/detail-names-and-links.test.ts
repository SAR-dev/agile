import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ticketChecklistItems, ticketEvents, ticketLinks, ticketWatchers } from "@/db/schema/tickets";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey, listEventsPage } from "@/lib/tickets/read-model-detail";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => ({ db: (await import("../factories/test-db")).testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const eng = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ops = await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctx = (user: typeof owner, role: "owner" | "member" = "owner"): Ctx => ({
    userId: user.id,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, workspace, eng, ops, ownerCtx: ctx(owner, "owner"), memberCtx: ctx(member, "member") };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("ticket detail names, events and links", () => {
  it("resolves event names for every referenced record kind and omits deleted comments", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Target", type: "task" });
    const parent = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Parent", type: "story" });
    const [sprint] = await db
      .insert(await import("@/db/schema/sprints").then((m) => m.sprints))
      .values({ projectId: s.eng.id, name: "Sprint 7", state: "active" })
      .returning();
    const [release] = await db
      .insert(await import("@/db/schema/projects").then((m) => m.projectReleases))
      .values({ projectId: s.eng.id, name: "v2.0" })
      .returning();
    const [component] = await db
      .insert(await import("@/db/schema/projects").then((m) => m.projectComponents))
      .values({ projectId: s.eng.id, name: "API" })
      .returning();
    const [label] = await db
      .insert(await import("@/db/schema/projects").then((m) => m.labels))
      .values({ projectId: s.eng.id, name: "backend", color: "blue" })
      .returning();
    const [liveComment] = await db
      .insert(await import("@/db/schema/comments").then((m) => m.comments))
      .values({ ticketId: ticket.id, authorId: s.owner.id, bodyText: `${"x".repeat(250)}`, bodyJson: { type: "doc", content: [] } })
      .returning();
    const [deletedComment] = await db
      .insert(await import("@/db/schema/comments").then((m) => m.comments))
      .values({
        ticketId: ticket.id,
        authorId: s.owner.id,
        bodyText: "gone",
        bodyJson: { type: "doc", content: [] },
        deletedAt: new Date(),
      })
      .returning();
    await db.insert(ticketEvents).values([
      { ticketId: ticket.id, actorId: s.owner.id, type: "field_changed", payload: { field: "assigneeId", from: null, to: s.member.id } },
      { ticketId: ticket.id, actorId: s.owner.id, type: "field_changed", payload: { field: "sprintId", from: null, to: sprint!.id } },
      { ticketId: ticket.id, actorId: s.owner.id, type: "field_changed", payload: { field: "releaseId", from: null, to: release!.id } },
      { ticketId: ticket.id, actorId: s.owner.id, type: "field_changed", payload: { field: "componentId", from: null, to: component!.id } },
      { ticketId: ticket.id, actorId: s.owner.id, type: "field_changed", payload: { field: "parentId", from: null, to: parent.id } },
      { ticketId: ticket.id, actorId: s.owner.id, type: "label_added", payload: { labelId: label!.id } },
      { ticketId: ticket.id, actorId: s.owner.id, type: "comment_pinned", payload: { commentId: liveComment!.id } },
      { ticketId: ticket.id, actorId: s.owner.id, type: "comment_resolved", payload: { commentId: deletedComment!.id } },
    ]);

    const detail = await getByKey(s.ownerCtx, s.workspace.id, "ENG-1");
    const names = Object.values(detail.events.reduce<Record<string, string>>((acc, event) => ({ ...acc, ...event.names }), {}));
    expect(names).toContain("Member");
    expect(names).toContain("Sprint 7");
    expect(names).toContain("v2.0");
    expect(names).toContain("API");
    expect(names).toContain("ENG-2");
    expect(names).toContain("backend");
    expect(names).toContain("x".repeat(200));
    expect(names).not.toContain("gone");
  });

  it("pages activity with before and reports hasMore", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Activity", type: "task" });
    await db.insert(ticketEvents).values(
      Array.from({ length: 105 }, (_, i) => ({
        ticketId: ticket.id,
        actorId: s.owner.id,
        type: "field_changed" as const,
        payload: { field: "estimate", from: String(i), to: String(i + 1) },
      })),
    );
    const all = await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, ticket.id));
    const maxId = Math.max(...all.map((row) => row.id));
    const first = await listEventsPage(s.ownerCtx, s.workspace.id, "ENG-1", String(maxId + 1));
    expect(first.events).toHaveLength(100);
    expect(first.hasMore).toBe(true);
    const second = await listEventsPage(s.ownerCtx, s.workspace.id, "ENG-1", first.events[99]!.id);
    expect(second.events).toHaveLength(6);
    expect(second.hasMore).toBe(false);
  });

  it("renders both directions of link types and hides linked tickets in restricted projects", async () => {
    const s = await setup();
    const a = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "A", type: "task" });
    const b = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "B", type: "task" });
    const c = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "C", type: "task" });
    const d = await create(s.ownerCtx, s.workspace.id, { projectKey: "OPS", title: "D", type: "task" });
    const { linkTicket } = await import("@/lib/tickets/links");
    const keyOf = (row: { number: number }) => `ENG-${row.number}`;
    await linkTicket(s.ownerCtx, s.workspace.id, keyOf(a), keyOf(b), "blocks");
    await linkTicket(s.ownerCtx, s.workspace.id, keyOf(a), keyOf(c), "duplicates");
    await linkTicket(s.ownerCtx, s.workspace.id, keyOf(a), "OPS-1", "relates to");
    expect((await getByKey(s.ownerCtx, s.workspace.id, "ENG-1")).linked.map((link) => link.type).sort()).toEqual([
      "blocks",
      "duplicates",
      "relates to",
    ]);
    expect((await getByKey(s.ownerCtx, s.workspace.id, "ENG-2")).linked).toMatchObject([{ type: "is blocked by" }]);
    expect((await getByKey(s.ownerCtx, s.workspace.id, "ENG-3")).linked).toMatchObject([{ type: "is duplicated by" }]);
    expect((await getByKey(s.ownerCtx, s.workspace.id, "OPS-1")).linked).toMatchObject([{ type: "relates to" }]);

    await restrictProject(s.ops.id);
    const memberView = await getByKey(s.memberCtx, s.workspace.id, "ENG-1");
    expect(memberView.linked.map((link) => link.type).sort()).toEqual(["blocks", "duplicates"]);
    expect((await getByKey(s.ownerCtx, s.workspace.id, "ENG-1")).linked).toHaveLength(3);
  });

  it("assembles parentKey, watchers, watching, checklist, custom fields and dates", async () => {
    const s = await setup();
    const parent = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Parent", type: "story" });
    const child = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Child", type: "subtask", parentId: parent.id });
    await db.insert(ticketWatchers).values({ ticketId: child.id, userId: s.member.id, reason: "manual" });
    await db.insert(ticketChecklistItems).values({ ticketId: child.id, label: "Verify", done: true, rank: "a0" });
    const detail = await getByKey(s.memberCtx, s.workspace.id, "ENG-2");
    expect(detail.parentKey).toBe("ENG-1");
    expect(detail.watchers.map((w) => w.name)).toContain("Member");
    expect(detail.watching).toBe(true);
    expect(detail.checklist).toMatchObject([{ label: "Verify", done: true }]);
    expect(detail.meeting).toBeNull();
    expect(detail.resolvedAt).toBeNull();
    expect(detail.triagedAt).toBeNull();
    expect(detail.descriptionJson).toBeNull();
  });
});
