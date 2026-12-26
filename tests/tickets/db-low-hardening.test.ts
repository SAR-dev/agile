import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { importRuns } from "@/db/schema/import";
import { meetings } from "@/db/schema/meetings";
import { tickets as I } from "@/db/schema/tickets";
import { pages, pageVersions, spaces } from "@/db/schema/wiki";
import { statuses, ticketTypes } from "@/db/schema/workspaces";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const causeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "accepted",
    (error: { cause?: Error; message: string }) => error.cause?.message ?? error.message,
  );

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const [space] = await db.insert(spaces).values({ workspaceId: workspace.id, key: "DOCS", name: "Docs", createdBy: owner.id }).returning();
  return { owner, workspace, project, space: space! };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("page integrity (finding 11, N9)", () => {
  it("rejects page cycles and cross-page current versions in the database", async () => {
    const s = await setup();
    const [a] = await db.insert(pages).values({ spaceId: s.space.id, title: "A", createdBy: s.owner.id }).returning();
    const [b] = await db.insert(pages).values({ spaceId: s.space.id, title: "B", parentId: a!.id, createdBy: s.owner.id }).returning();
    expect(await causeOf(db.update(pages).set({ parentId: b!.id }).where(eq(pages.id, a!.id)))).toMatch(/cycle/);

    const [other] = await db.insert(pages).values({ spaceId: s.space.id, title: "Other", createdBy: s.owner.id }).returning();
    const [version] = await db
      .insert(pageVersions)
      .values({ pageId: other!.id, versionNumber: 1, title: "Other", contentJson: {}, authorId: s.owner.id })
      .returning();
    expect(await causeOf(db.update(pages).set({ currentVersionId: version!.id }).where(eq(pages.id, a!.id)))).toMatch(/foreign key/i);
    await db.update(pages).set({ currentVersionId: version!.id }).where(eq(pages.id, other!.id));
  });

  it("keeps tickets.resolved_at in sync when a status category changes by direct SQL", async () => {
    const s = await setup();
    const [status] = await db
      .insert(statuses)
      .values({ workspaceId: s.workspace.id, key: "review", name: "Review", category: "todo", rank: "a0" })
      .returning();
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Work" });
    await db.update(I).set({ statusId: status!.id }).where(eq(I.id, ticket.id));
    expect((await db.select().from(I).where(eq(I.id, ticket.id)))[0]?.resolvedAt).toBeNull();

    await db.update(statuses).set({ category: "done" }).where(eq(statuses.id, status!.id));
    expect((await db.select().from(I).where(eq(I.id, ticket.id)))[0]?.resolvedAt).not.toBeNull();

    await db.update(statuses).set({ category: "doing" }).where(eq(statuses.id, status!.id));
    expect((await db.select().from(I).where(eq(I.id, ticket.id)))[0]?.resolvedAt).toBeNull();
  });
});

describe("constraints and indexes (findings 12, 15)", () => {
  it("declares the foreign-key and retention indexes", async () => {
    const rows = await db.execute(sql`select indexname from pg_indexes where schemaname = 'public'`);
    const names = new Set(rows.rows.map((row) => String((row as { indexname: string }).indexname)));
    for (const name of [
      "pages_parent_idx",
      "page_comments_parent_comment_idx",
      "meetings_agenda_page_idx",
      "meeting_action_items_ticket_idx",
      "automation_runs_ticket_idx",
      "status_transitions_from_status_idx",
      "status_transitions_to_status_idx",
      "notifications_workspace_idx",
      "notifications_ticket_idx",
      "notifications_comment_idx",
      "notifications_page_idx",
      "notifications_page_comment_idx",
      "saved_filters_project_idx",
      "notifications_created_idx",
      "webhook_deliveries_created_idx",
      "automation_runs_created_idx",
    ]) {
      expect(names.has(name), name).toBe(true);
    }
  });

  it("enforces kind/status checks and non-null ranks", async () => {
    const s = await setup();
    const [page] = await db.insert(pages).values({ spaceId: s.space.id, title: "Agenda", createdBy: s.owner.id }).returning();
    expect(
      await causeOf(
        db.insert(meetings).values({
          workspaceId: s.workspace.id,
          agendaPageId: page!.id,
          title: "M",
          meetingDate: "2026-12-25",
          kind: "party",
          createdBy: s.owner.id,
        }),
      ),
    ).toMatch(/meetings_kind_check/);
    expect(await causeOf(db.insert(importRuns).values({ workspaceId: s.workspace.id, source: "jira", status: "weird" }))).toMatch(
      /import_runs_status_check/,
    );
    expect(
      await causeOf(
        db.execute(
          sql`insert into statuses (workspace_id, key, name, category, rank) values (${s.workspace.id}, 'bad', 'Bad', 'todo', null)`,
        ),
      ),
    ).toMatch(/not-null/);
  });
});

describe("ticket-type parent rule guard (N10, database half)", () => {
  it("refuses a rule change that would invalidate live children of tickets of this type", async () => {
    const s = await setup();
    const [epicChild] = await db
      .insert(ticketTypes)
      .values({ workspaceId: s.workspace.id, key: "STORY", name: "Story", parentRule: "epic_child", rank: "a0" })
      .returning();
    const [task] = await db
      .insert(ticketTypes)
      .values({ workspaceId: s.workspace.id, key: "SUB", name: "Subtask", parentRule: "subtask", rank: "a1" })
      .returning();
    const parent = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Parent" });
    await db.update(I).set({ typeId: epicChild!.id }).where(eq(I.id, parent.id));
    const child = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Child" });
    await db.update(I).set({ typeId: task!.id, parentId: parent.id }).where(eq(I.id, child.id));
    expect(await causeOf(db.update(ticketTypes).set({ parentRule: "none" }).where(eq(ticketTypes.id, epicChild!.id)))).toMatch(
      /children of tickets of this type/,
    );
  });
});
