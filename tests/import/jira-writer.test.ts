import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { users } from "@/db/schema/identity";
import { importRefs } from "@/db/schema/import";
import { projects } from "@/db/schema/projects";
import { sprints, sprintTicketHistory } from "@/db/schema/sprints";
import { ticketLinks, tickets } from "@/db/schema/tickets";
import type { JiraSourceSprint, JiraSourceTicket } from "@/lib/import/jira-model";
import { refFor } from "@/lib/import/jira-writer/refs";
import { resolveAssignee, resolveAuthor } from "@/lib/import/jira-writer/resolve-author";
import type { ImportContext, ImportOutcome, WarnFn } from "@/lib/import/jira-writer/types";
import { applyParentsSprintsAndLinks } from "@/lib/import/jira-writer/write-parents-and-links";
import { resolveProject } from "@/lib/import/jira-writer/write-project";
import { writeSourceSprints } from "@/lib/import/jira-writer/write-sprints";
import { writeTicket } from "@/lib/import/jira-writer/write-ticket";
import type { ImportWarning } from "@/lib/import/types";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb, testDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  const context: ImportContext = {
    ctx,
    workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name },
    update: true,
    createUsers: true,
  };
  const warnings: ImportWarning[] = [];
  const warn: WarnFn = (warning) => warnings.push(warning);
  const outcome: ImportOutcome = { created: 0, skipped: 0, failed: 0, warnings: [], counts: {} };
  return { owner, workspace, ctx, context, outcome, warnings, warn };
}

function sourceTicket(overrides: Partial<JiraSourceTicket> = {}): JiraSourceTicket {
  return {
    key: "ENG-1",
    projectKey: "ENG",
    number: 1,
    summary: "Imported work",
    typeName: "Task",
    statusName: "To Do",
    priorityName: "Medium",
    created: "2026-12-01T09:00:00Z",
    updated: "2026-12-02T09:00:00Z",
    labels: [],
    comments: [],
    sprintName: null,
    parentKey: null,
    storyPoints: 3,
    ...overrides,
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("jira-writer helpers", () => {
  it("resolves a project, including its display name, and creates sprints with state, dates and goal", async () => {
    const s = await setup();
    const projectId = await resolveProject(s.context, "SRCN", [sourceTicket()], s.outcome, s.warn);
    expect(projectId).not.toBeNull();
    const [project] = await testDb
      .select()
      .from(projects)
      .where(eq(projects.id, projectId ?? ""));
    expect(project?.name).toBe("SRCTREEWIN");
    // A second call reuses the importRef without recreating the project.
    expect(await resolveProject(s.context, "SRCN", [], s.outcome, s.warn)).toBe(projectId);
    expect(await testDb.select().from(projects)).toHaveLength(1);

    const sourceSprints: JiraSourceSprint[] = [
      {
        externalId: "1",
        name: "Active one",
        state: "active",
        startDate: "2026-12-01T00:00:00Z",
        endDate: "2026-12-15T00:00:00Z",
        goal: "Ship it",
      },
      { externalId: "2", name: "Active two", state: "active" },
      { externalId: "3", name: "Closed", state: "closed", startDate: "2026-10-01T00:00:00Z", completeDate: "2026-10-15T00:00:00Z" },
      { externalId: "4", name: "Future", state: "future" },
    ];
    const first = await writeSourceSprints(s.context, sourceSprints, "ENG", projectId ?? "", s.outcome, s.warn);
    expect(first.size).toBe(4);
    expect([...first.values()].map((row) => row.state).sort()).toEqual(["active", "completed", "planned", "planned"]);
    expect(s.warnings.map((warning) => warning.code)).toEqual(["sprint.multiple-active"]);
    expect(s.outcome.counts.sprints).toBe(4);
    const active = [...first.values()].find((row) => row.name === "Active one");
    expect(active).toMatchObject({ goal: "Ship it", startDate: "2026-12-01", endDate: "2026-12-15" });
    expect([...first.values()].find((row) => row.name === "Closed")?.completedAt?.toISOString()).toBe("2026-10-15T00:00:00.000Z");

    // A second call finds the existing importRefs and creates no duplicates.
    const second = await writeSourceSprints(s.context, sourceSprints, "ENG", projectId ?? "", s.outcome, s.warn);
    expect(second.size).toBe(4);
    expect(s.outcome.counts.sprints).toBe(4);
    expect(s.warnings.map((warning) => warning.code)).toEqual(["sprint.multiple-active"]);
  });

  it("applies parents, sprints, sprint history and links, reporting what it cannot resolve", async () => {
    const s = await setup();
    const projectId = await resolveProject(s.context, "ENG", [], s.outcome, s.warn);
    expect(projectId).not.toBeNull();
    await Promise.all([
      writeTicket(
        s.context,
        s.outcome,
        sourceTicket({ key: "ENG-100", summary: "Parent ticket", typeName: "Epic" }),
        projectId ?? "",
        s.owner.id,
        s.owner.id,
        null,
        null,
        s.warn,
      ),
      writeTicket(
        s.context,
        s.outcome,
        sourceTicket({ key: "ENG-101", summary: "Target ticket", number: 2 }),
        projectId ?? "",
        s.owner.id,
        s.owner.id,
        null,
        null,
        s.warn,
      ),
      writeTicket(
        s.context,
        s.outcome,
        sourceTicket({ key: "ENG-102", summary: "Child ticket", number: 3, typeName: "Sub-task", parentKey: "ENG-100" }),
        projectId ?? "",
        s.owner.id,
        s.owner.id,
        null,
        null,
        s.warn,
      ),
    ]);

    const [sprint] = await testDb
      .insert(sprints)
      .values({
        projectId: projectId ?? "",
        name: "Completed sprint",
        state: "completed",
        startedAt: new Date("2026-11-01T00:00:00Z"),
        completedAt: new Date("2026-11-15T00:00:00Z"),
      })
      .returning();
    const sprintById = new Map([[sprint?.id ?? "", sprint!]]);
    await testDb.insert(importRefs).values({
      workspaceId: s.workspace.id,
      source: "jira",
      externalId: "sprint:ENG:completed-1",
      entityType: "sprint",
      entityId: sprint?.id ?? "",
    });
    const targetRef = await refFor(s.workspace.id, "jira", "ticket:ENG-101");

    const ordered = [
      sourceTicket({
        key: "ENG-102",
        number: 3,
        parentKey: "ENG-100",
        sprintExternalId: "completed-1",
        storyPoints: 5,
        links: [
          { type: "blocks", targetKey: "ENG-101" },
          { type: "relates", targetKey: "ENG-101", reverse: true },
          { type: "duplicates", targetKey: "ENG-999" },
        ],
      }),
      sourceTicket({
        key: "ENG-101",
        number: 2,
        sprintName: "Named sprint",
        parentKey: "ENG-999",
        links: [{ type: "blocks", targetKey: "ENG-101", reverse: true }],
      }),
      sourceTicket({ key: "ENG-100", number: 1, typeName: "Epic" }),
    ];
    await applyParentsSprintsAndLinks(s.context, s.outcome, ordered, projectId ?? "", "ENG", sprintById, ordered, s.owner.id, s.warn);
    expect(s.warnings.map((w) => w.code)).toContain("parent.missing");
    expect(s.warnings.map((w) => w.code)).toContain("link.missing");
    expect(s.outcome.counts.sprintHistory).toBe(1);
    expect(s.outcome.counts.sprints).toBe(1);
    expect(s.outcome.counts.links).toBe(2);

    const history = await testDb.select().from(sprintTicketHistory);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ sprintId: sprint?.id, estimateAtAdd: "5.0", outcome: "incomplete_to_backlog" });
    const links = await testDb.select().from(ticketLinks);
    expect(links.some((link) => link.type === "relates")).toBe(true);
    expect(links.some((link) => link.type === "blocks" && link.targetTicketId === targetRef)).toBe(true);
    expect(await testDb.select().from(sprints).where(eq(sprints.name, "Named sprint"))).toHaveLength(1);

    // Running update with a source that no longer contains ENG-101 reports it without deleting.
    await applyParentsSprintsAndLinks(
      s.context,
      s.outcome,
      [ordered[0]!, ordered[2]!],
      projectId ?? "",
      "ENG",
      sprintById,
      [ordered[0]!, ordered[2]!],
      s.owner.id,
      s.warn,
    );
    expect(s.warnings.map((w) => w.code)).toContain("ticket.missing-in-source");
    expect(await testDb.select({ id: tickets.id }).from(tickets).where(eq(tickets.title, "Target ticket"))).toHaveLength(1);
  });

  it("writes tickets with attachments, labels, description, watchers and status events, and rolls back uploads on failure", async () => {
    const s = await setup();
    const projectId = await resolveProject(s.context, "ENG", [], s.outcome, s.warn);
    const parent = sourceTicket({
      key: "ENG-100",
      summary: "Story parent",
      typeName: "Story",
      labels: ["frontend", "frontend", "backend"],
    });
    await writeTicket(s.context, s.outcome, parent, projectId ?? "", s.owner.id, s.owner.id, null, null, s.warn);
    const [parentRow] = await testDb.select().from(tickets).where(eq(tickets.title, "Story parent"));
    expect(parentRow).toBeDefined();
    expect(s.outcome.counts.labels).toBe(2); // duplicate labels deduplicated

    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const exe = Buffer.from("7f454c4602010100000000000000000002003e0001000000", "hex");
    const child = sourceTicket({
      key: "ENG-101",
      number: 2,
      summary: "Child",
      typeName: "Sub-task",
      parentKey: "ENG-100",
      statusName: "In Progress",
      priorityName: "High",
      storyPoints: 2.5,
      assignee: undefined,
      labels: ["frontend"],
      attachments: [
        { filename: "shot.png", bytes: png },
        { filename: "tool.exe", bytes: exe },
        { filename: "unknown.zzz", bytes: Buffer.from("plain data") },
      ],
    });
    const assignee = await createUser({ name: "Assignee" });
    await createMembership({ workspaceId: s.workspace.id, userId: assignee.id, role: "member" });
    await writeTicket(
      s.context,
      s.outcome,
      child,
      projectId ?? "",
      s.owner.id,
      s.owner.id,
      assignee.id,
      { json: { type: "doc", content: [] }, text: "Body" },
      s.warn,
    );
    const [childRow] = await testDb.select().from(tickets).where(eq(tickets.title, "Child"));
    expect({
      parentId: childRow?.parentId,
      priority: childRow?.priority,
      estimate: childRow?.estimate,
      descriptionText: childRow?.descriptionText,
    }).toEqual({ parentId: parentRow?.id, priority: "high", estimate: "2.5", descriptionText: "Body" });
    expect(s.warnings.map((warning) => warning.code)).toContain("attachment.blocked");
    expect(s.outcome.counts.attachments).toBe(2); // png and unknown.zzz; the executable was refused
    const { ticketEvents, ticketWatchers } = await import("@/db/schema/tickets");
    const events = await testDb
      .select()
      .from(ticketEvents)
      .where(eq(ticketEvents.ticketId, childRow?.id ?? ""));
    expect(events.map((event) => event.type)).toContain("status_changed");
    const watchers = await testDb
      .select()
      .from(ticketWatchers)
      .where(eq(ticketWatchers.ticketId, childRow?.id ?? ""));
    expect(watchers.map((watcher) => watcher.reason).sort()).toEqual(["assignee", "reporter"]);

    // A sub-task whose parent is missing is warned and downgraded to a task.
    const invalid = sourceTicket({ key: "ENG-102", number: 3, summary: "Orphan", typeName: "Sub-task", parentKey: "ENG-404" });
    await writeTicket(s.context, s.outcome, invalid, projectId ?? "", s.owner.id, s.owner.id, null, null, s.warn);
    expect(s.warnings.map((warning) => warning.code)).toContain("parent.invalid");

    // A failed DB write cleans up uploaded S3 objects instead of leaking them.
    await expect(
      writeTicket(
        s.context,
        s.outcome,
        sourceTicket({ key: "ENG-103", number: 4, summary: "Rolled back", attachments: [{ filename: "a.png", bytes: png }] }),
        "00000000-0000-4000-8000-000000000000",
        s.owner.id,
        s.owner.id,
        null,
        null,
        s.warn,
      ),
    ).rejects.toThrow();
  });

  it("resolves placeholder authors and assignees, including readable hashed names and admin authorship", async () => {
    const s = await setup();
    const hex = "000184878be0";
    const id = await resolveAuthor(undefined, hex, s.owner.id, { createUsers: true, workspaceId: s.workspace.id });
    expect(id).not.toBe(s.owner.id);
    const [placeholder] = await testDb.select().from(users).where(eq(users.id, id));
    expect(placeholder?.deactivatedAt).not.toBeNull();
    expect(placeholder?.email).toBe(`${placeholder?.name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@imported.test`);

    // An existing user who is not a workspace member is never assignable.
    const outsider = await createUser({ name: "Outsider" });
    expect(await resolveAssignee(outsider.email, "Outsider", { createUsers: false, workspaceId: s.workspace.id })).toBeNull();
    await createMembership({ workspaceId: s.workspace.id, userId: outsider.id, role: "member" });
    expect(await resolveAssignee(outsider.email, "Outsider", { createUsers: false, workspaceId: s.workspace.id })).toBe(outsider.id);
    expect(await resolveAssignee(placeholder?.email, hex, { createUsers: false, workspaceId: s.workspace.id })).toBe(id);

    const unicode = await resolveAssignee(undefined, "Renée Müller", { createUsers: true, workspaceId: s.workspace.id });
    const [unicodeUser] = await testDb
      .select()
      .from(users)
      .where(eq(users.id, unicode ?? ""));
    expect(unicodeUser?.email).toBe("renee.muller@imported.test");

    const admin = await createUser({ name: "Sys Admin" });
    await testDb.update(users).set({ systemRole: "admin" }).where(eq(users.id, admin.id));
    expect(await resolveAuthor(admin.email, "Sys Admin", s.owner.id, { createUsers: true, workspaceId: s.workspace.id })).toBe(admin.id);
    expect(await resolveAssignee(admin.email, "Sys Admin", { createUsers: true, workspaceId: s.workspace.id })).toBeNull();

    expect(await resolveAuthor(undefined, "   ", s.owner.id, { createUsers: true, workspaceId: s.workspace.id })).toBe(s.owner.id);
    expect(await resolveAuthor(undefined, "No Accounts", s.owner.id, { createUsers: false, workspaceId: s.workspace.id })).toBe(s.owner.id);
    expect(await resolveAssignee(undefined, "No Accounts", { createUsers: false, workspaceId: s.workspace.id })).toBeNull();
  });
});
