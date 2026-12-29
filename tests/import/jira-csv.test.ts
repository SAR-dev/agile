import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { importRefs } from "@/db/schema/import";
import { labels, projects } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { tickets } from "@/db/schema/tickets";
import { memberships, statuses } from "@/db/schema/workspaces";
import { importJiraTickets, verifyJiraImport } from "@/lib/import/import-jira";
import { resolveImportedKey } from "@/lib/import/old-keys";
import type { CsvTicket } from "@/lib/import/sources/jira-csv";
import { readJiraCsv } from "@/lib/import/sources/jira-csv";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const DIR = path.resolve("tests/import/fixtures/demo/small");

async function setup() {
  const owner = await createUser({ name: "Import Owner", email: "import-owner@example.test" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "import-demo" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  return { owner, workspace, ctx, target: { id: workspace.id, slug: workspace.slug, name: workspace.name } };
}

async function csvFromDisk() {
  return readJiraCsv(await readFile(path.join(DIR, "jira/csv/export.csv"), "utf8"));
}

beforeEach(async () => {
  await resetTestDb();
});

describe("Jira CSV import", () => {
  it("imports every ticket, comment and label from the demo CSV", async () => {
    const { ctx, target, workspace } = await setup();
    const manifest = JSON.parse(await readFile(path.join(DIR, "manifest.json"), "utf8")) as { jira: Record<string, number> };
    const csv = await csvFromDisk();

    const outcome = await importJiraTickets({ ctx, workspace: target, update: false }, csv);

    expect(outcome.failed).toBe(0);
    expect(outcome.created).toBe(manifest.jira.tickets);
    expect(outcome.counts.tickets).toBe(manifest.jira.tickets);
    expect(outcome.counts.comments).toBe(manifest.jira.comments);

    const [project] = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id));
    expect(project?.key).toBe("ENG");
    expect(project?.nextTicketNumber).toBe((manifest.jira.tickets ?? 0) + 1);
    const rows = await db
      .select()
      .from(tickets)
      .where(eq(tickets.projectId, project?.id ?? ""));
    expect(rows).toHaveLength(manifest.jira.tickets ?? 0);
    expect(new Set(rows.map((row) => row.rank)).size).toBe(rows.length);
    expect(rows.every((row) => row.reporterId !== null)).toBe(true);
    expect(await db.select().from(labels)).toHaveLength(2);
    const commentRows = await db.select().from(comments);
    expect(commentRows).toHaveLength(manifest.jira.comments ?? 0);
  });

  it("is idempotent: a second run creates nothing", async () => {
    const { ctx, target } = await setup();
    const first = await importJiraTickets({ ctx, workspace: target, update: false }, await csvFromDisk());
    const second = await importJiraTickets({ ctx, workspace: target, update: false }, await csvFromDisk());
    expect(first.created).toBeGreaterThan(0);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(first.created);
    expect(await db.select().from(importRefs)).toHaveLength(first.created + 1); // + the project ref
  });

  it("resolves parents and sprints from optional CSV columns", async () => {
    const { ctx, target, workspace } = await setup();
    const csv = readJiraCsv(
      [
        "Ticket key,Summary,Ticket Type,Status,Priority,Sprint,Parent key",
        "OPS-101,Parent task,Task,To Do,Medium,Sprint X,",
        "OPS-102,Child task,Sub-task,To Do,Medium,Sprint X,OPS-101",
      ].join("\n"),
    );
    const outcome = await importJiraTickets({ ctx, workspace: target, update: false }, csv);
    expect(outcome.created).toBe(2);

    const [project] = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id));
    const rows = await db
      .select()
      .from(tickets)
      .where(eq(tickets.projectId, project?.id ?? ""));
    const parent = rows.find((row) => row.title === "Parent task");
    const child = rows.find((row) => row.title === "Child task");
    expect(child?.parentId).toBe(parent?.id);
    expect(child?.sprintId).toBe(parent?.sprintId);
    expect(child?.sprintId).not.toBeNull();
    expect(await db.select().from(sprints)).toHaveLength(1);

    expect(await verifyJiraImport(workspace.id, "OPS")).toEqual({ tickets: 2, comments: 0 });
  });

  it("creates deactivated placeholder users with --create-users", async () => {
    const { ctx, target, workspace } = await setup();
    const ticket = {
      key: "OPS-1",
      projectKey: "OPS",
      number: 1,
      summary: "Placeholder author",
      typeName: "Task",
      statusName: "To Do",
      priorityName: "Medium",
      created: "2026-01-01T00:00:00Z",
      updated: "2026-01-02T00:00:00Z",
      labels: [],
      comments: [],
      commentDetails: [
        {
          bodyJson: { type: "doc", content: [] },
          bodyText: "from a departed colleague",
          author: { displayName: "Gone Person", email: "gone@example.test" },
          createdAt: "2026-01-02T00:00:00Z",
        },
      ],
      sprintName: null,
      parentKey: null,
      storyPoints: null,
    };
    const outcome = await importJiraTickets(
      { ctx, workspace: target, update: false, createUsers: true },
      { projectKey: "OPS", tickets: [ticket], warnings: [] },
    );
    expect(outcome.failed).toBe(0);
    const [user] = await db.select().from(users).where(eq(users.email, "gone@example.test"));
    expect(user?.deactivatedAt).not.toBeNull();
    expect(
      await db
        .select()
        .from(memberships)
        .where(eq(memberships.userId, user?.id ?? "")),
    ).toHaveLength(1);
    const [comment] = await db.select().from(comments);
    expect(comment?.authorId).toBe(user?.id);
    expect((await db.select().from(users).where(eq(users.id, ctx.userId)))[0]?.deactivatedAt).toBeNull();
    void workspace;
  });

  it("re-applies source fields only with --update", async () => {
    const { ctx, target, workspace } = await setup();
    const csv = await csvFromDisk();
    await importJiraTickets({ ctx, workspace: target, update: false }, csv);
    const first = csv.tickets[0] as CsvTicket;
    const changed = { ...csv, tickets: [{ ...first, summary: "Updated summary" }] };

    const skipped = await importJiraTickets({ ctx, workspace: target, update: false }, changed);
    expect(skipped.skipped).toBe(1);
    const applied = await importJiraTickets({ ctx, workspace: target, update: true }, changed);
    expect(applied.counts.updated).toBe(1);

    const [project] = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id));
    const rows = await db
      .select()
      .from(tickets)
      .where(eq(tickets.projectId, project?.id ?? ""));
    expect(rows.find((row) => row.number === first.number)?.title).toBe("Updated summary");
  });

  it("resolves old Jira keys to the imported ticket", async () => {
    const { ctx, target, workspace } = await setup();
    const csv = readJiraCsv(["Ticket key,Summary,Ticket Type", "ENG-777,Old key,Task"].join("\n"));
    await importJiraTickets({ ctx, workspace: target, update: false }, csv);
    const [project] = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id));
    const [row] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.projectId, project?.id ?? ""));
    expect(await resolveImportedKey(workspace.id, "eng-777")).toBe(`${project?.key}-${row?.number}`);
    expect(await resolveImportedKey(workspace.id, "ENG-999")).toBeNull();
    expect(await resolveImportedKey(crypto.randomUUID(), "ENG-777")).toBeNull();
  });

  it("keeps the historical created/updated timestamps", async () => {
    const { ctx, target, workspace } = await setup();
    const csv = readJiraCsv(
      [
        "Ticket key,Summary,Ticket Type,Status,Priority,Created,Updated",
        "TIM-1,Old ticket,Task,Done,High,2020-01-02 03:04:05,2021-02-03 04:05:06",
      ].join("\n"),
    );
    await importJiraTickets({ ctx, workspace: target, update: false }, csv);
    const [project] = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id));
    const [row] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.projectId, project?.id ?? ""));
    expect(row?.createdAt.toISOString()).toBe("2020-01-02T03:04:05.000Z");
    expect(row?.updatedAt.toISOString()).toBe("2021-02-03T04:05:06.000Z");
    const [statusRow] = await db
      .select()
      .from(statuses)
      .where(eq(statuses.id, row?.statusId ?? ""));
    expect(statusRow?.key).toBe("done");
    expect(row?.priority).toBe("high");
  });

  it("reads the column names, repeated columns and dates of a real Jira export", () => {
    const csv = readJiraCsv(
      [
        "Summary,Issue key,Issue id,Issue Type,Created,Labels,Labels,Sprint,Sprint,Parent,Parent key",
        "Real row,OPS-2,10002,Bug,29/Dec/26 3:04 PM,api,ui,Sprint 1,Sprint 2,10001,OPS-1",
      ].join("\n"),
    );
    expect(csv.tickets[0]).toMatchObject({
      key: "OPS-2",
      typeName: "Bug",
      labels: ["api", "ui"],
      sprintName: "Sprint 2",
      parentKey: "OPS-1",
      created: new Date(2026, 11, 29, 15, 4).toISOString(),
    });
  });
});
