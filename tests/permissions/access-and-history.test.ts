import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { apiTokens, automationRules, webhookSubscriptions } from "@/db/schema/api";
import { projectMemberChanges, projectMembers, projects } from "@/db/schema/projects";
import { sprints, sprintTicketHistory } from "@/db/schema/sprints";
import { tickets, ticketWatchers } from "@/db/schema/tickets";
import { pagePermissions, pages, pageWatchers, spaces } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { setProjectMember, setProjectRestricted } from "@/lib/projects/members";
import { completeSprint } from "@/lib/sprints/lifecycle";
import { declineTriage } from "@/lib/tickets/triage";
import { archive, restoreTicket, update } from "@/lib/tickets/update";
import { leaveWorkspace, removeMember } from "@/lib/workspaces/service";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const other = await createUser({ name: "Other" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: other.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx = await loadCtxForUser(owner.id);
  return { owner, member, other, workspace, project, ownerCtx, at: { workspaceId: workspace.id, projectId: project.id } };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("restricted switch (S2, P2)", () => {
  it("listing a viewer does not lock anyone else out", async () => {
    const s = await setup();
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "viewer" });
    expect(can(await loadCtxForUser(s.other.id), "ticket:edit", s.at)).toBe(true);
    expect(can(await loadCtxForUser(s.member.id), "ticket:edit", s.at)).toBe(false);
  });

  it("needs a lead to restrict, and stays restricted when the list empties", async () => {
    const s = await setup();
    await expect(setProjectRestricted(s.ownerCtx, s.workspace.id, "ENG", true)).rejects.toThrow();
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "lead" });
    await setProjectRestricted(s.ownerCtx, s.workspace.id, "ENG", true);
    expect(can(await loadCtxForUser(s.other.id), "project:view", s.at)).toBe(false);
    await expect(setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: null })).rejects.toThrow();

    await db.delete(projectMembers).where(eq(projectMembers.projectId, s.project.id));
    expect(can(await loadCtxForUser(s.other.id), "project:view", s.at)).toBe(false);
  });

  it("only leads and owners can flip the switch", async () => {
    const s = await setup();
    await expect(setProjectRestricted(await loadCtxForUser(s.other.id), s.workspace.id, "ENG", false)).rejects.toThrow();
  });
});

describe("member departure (S3, DB N1)", () => {
  async function seeded() {
    const s = await setup();
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "lead" });
    await db
      .update(projects)
      .set({ leadId: s.member.id, triageAssigneeIds: [s.member.id] })
      .where(eq(projects.id, s.project.id));
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Open work" });
    await db.update(tickets).set({ assigneeId: s.member.id }).where(eq(tickets.id, ticket.id));
    await db.insert(ticketWatchers).values({ ticketId: ticket.id, userId: s.member.id });
    await db.insert(apiTokens).values({ workspaceId: s.workspace.id, name: "t", tokenHash: "h", tokenPrefix: "p", createdBy: s.member.id });
    await db.insert(webhookSubscriptions).values({
      workspaceId: s.workspace.id,
      url: "https://hooks.example.test/events",
      events: ["*"],
      secret: "encrypted",
      createdBy: s.member.id,
    });
    await db.insert(automationRules).values({
      workspaceId: s.workspace.id,
      projectId: s.project.id,
      name: "Old rule",
      trigger: "ticket.created",
      actions: [],
      createdBy: s.member.id,
    });
    return { ...s, ticket };
  }

  async function expectNothingLeft(s: Awaited<ReturnType<typeof seeded>>) {
    expect(await db.select().from(projectMembers).where(eq(projectMembers.userId, s.member.id))).toEqual([]);
    expect(await db.select().from(ticketWatchers).where(eq(ticketWatchers.userId, s.member.id))).toEqual([]);
    expect(await db.select().from(webhookSubscriptions).where(eq(webhookSubscriptions.createdBy, s.member.id))).toEqual([]);
    const [rule] = await db.select().from(automationRules).where(eq(automationRules.createdBy, s.member.id));
    expect(rule?.enabled).toBe(false);
    expect(rule?.disabledReason).toBe("actor_left");
    const [project] = await db.select().from(projects).where(eq(projects.id, s.project.id));
    expect([project?.leadId, project?.triageAssigneeIds]).toEqual([null, []]);
    const [ticket] = await db.select().from(tickets).where(eq(tickets.id, s.ticket.id));
    expect(ticket?.assigneeId).toBeNull();
    const [token] = await db.select().from(apiTokens).where(eq(apiTokens.createdBy, s.member.id));
    expect(token?.revokedAt).not.toBeNull();
  }

  it("removal clears grants, watches, assignments and tokens, and re-inviting restores nothing", async () => {
    const s = await seeded();
    await removeMember(s.ownerCtx, s.workspace.slug, s.member.id);
    await expectNothingLeft(s);
    const changes = await db.select().from(projectMemberChanges).where(eq(projectMemberChanges.targetUserId, s.member.id));
    expect(changes.some((change) => change.toRole === null && change.actorId === s.owner.id)).toBe(true);
    await createMembership({ workspaceId: s.workspace.id, userId: s.member.id, role: "member" });
    expect((await loadCtxForUser(s.member.id)).projectRoles.size).toBe(0);
  });

  it("leaving does the same", async () => {
    const s = await seeded();
    await leaveWorkspace(await loadCtxForUser(s.member.id), s.workspace.slug);
    await expectNothingLeft(s);
  });

  it("a direct membership delete (CLI path) is covered by the trigger", async () => {
    const s = await seeded();
    await db.delete(memberships).where(eq(memberships.userId, s.member.id));
    await expectNothingLeft(s);
  });
});

describe("ACL revocation cleans watchers (N7)", () => {
  it("removing a project member drops their ticket watch", async () => {
    const s = await setup();
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "viewer" });
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Watched" });
    await db.insert(ticketWatchers).values({ ticketId: ticket.id, userId: s.member.id });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: null });
    expect(await db.select().from(ticketWatchers).where(eq(ticketWatchers.userId, s.member.id))).toEqual([]);
  });

  it("revoking a page grant drops that page watch", async () => {
    const s = await setup();
    const [space] = await db
      .insert(spaces)
      .values({ workspaceId: s.workspace.id, key: "DOCS", name: "Docs", createdBy: s.owner.id })
      .returning();
    const [page] = await db
      .insert(pages)
      .values({ spaceId: space!.id, title: "Guide", createdBy: s.owner.id, inheritSpaceAccess: false })
      .returning();
    await db.insert(pagePermissions).values({ pageId: page!.id, userId: s.member.id, access: "view" });
    await db.insert(pageWatchers).values({ pageId: page!.id, userId: s.member.id });
    await db.delete(pagePermissions).where(eq(pagePermissions.pageId, page!.id));
    expect(await db.select().from(pageWatchers).where(eq(pageWatchers.userId, s.member.id))).toEqual([]);
  });
});

describe("sprint history of deleted tickets (DB N2)", () => {
  async function inSprint(state: "planned" | "active" = "active") {
    const s = await setup();
    const [sprint] = await db.insert(sprints).values({ projectId: s.project.id, name: "S1", state }).returning();
    if (!sprint) throw new Error("no sprint");
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Work" });
    const key = `ENG-${ticket.number}`;
    await update(s.ownerCtx, s.workspace.id, key, { sprintId: sprint.id });
    const history = () => db.select().from(sprintTicketHistory).where(eq(sprintTicketHistory.ticketId, ticket.id));
    const open = async () => (await history()).filter((row) => row.removedAt === null).length;
    return { ...s, sprint, ticket, key, history, open };
  }

  it("archive closes the row and restore opens a new one", async () => {
    const s = await inSprint();
    await archive(s.ownerCtx, s.workspace.id, s.key);
    expect(await s.open()).toBe(0);
    await restoreTicket(s.ownerCtx, s.workspace.id, s.key);
    expect(await s.open()).toBe(1);
  });

  it("restoring after the sprint completed returns the ticket to the backlog", async () => {
    const s = await inSprint();
    await archive(s.ownerCtx, s.workspace.id, s.key);
    await completeSprint(s.ownerCtx, s.workspace.id, "ENG", s.sprint.id, { destination: "backlog" });
    const restored = await restoreTicket(s.ownerCtx, s.workspace.id, s.key);
    expect(await s.open()).toBe(0);
    const [row] = await db.select().from(tickets).where(eq(tickets.id, restored.id));
    expect(row?.sprintId).toBeNull();
  });

  it("triage decline closes the row too", async () => {
    const s = await inSprint("planned");
    await db.update(tickets).set({ inTriage: true }).where(eq(tickets.id, s.ticket.id));
    await declineTriage(s.ownerCtx, s.workspace.id, s.key);
    expect(await s.open()).toBe(0);
  });

  it("the database refuses open history for a deleted ticket", async () => {
    const s = await inSprint();
    await archive(s.ownerCtx, s.workspace.id, s.key);
    await expect(db.insert(sprintTicketHistory).values({ sprintId: s.sprint.id, ticketId: s.ticket.id })).rejects.toThrow();
  });
});
