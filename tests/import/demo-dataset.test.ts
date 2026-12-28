import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { tickets, ticketWatchers } from "@/db/schema/tickets";
import { memberships } from "@/db/schema/workspaces";
import { parseCsv } from "@/lib/import/csv";
import { importJiraTickets } from "@/lib/import/import-jira";
import type { JiraSourceTicket } from "@/lib/import/jira-model";
import { PEOPLE } from "../../scripts/jira-dataset/people";
import { seedPeople } from "../../scripts/jira-dataset/seed-people";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

const source = (assignee: string | null): JiraSourceTicket => ({
  key: "SRCN-1",
  projectKey: "SRCN",
  number: 1,
  summary: "Crash on push",
  typeName: "Bug",
  statusName: "To Do",
  priorityName: "Medium",
  assignee: assignee ? { displayName: assignee } : null,
  reporter: null,
  created: null,
  updated: null,
  description: null,
  labels: [],
  comments: [],
  storyPoints: null,
  sprintName: null,
  parentKey: null,
});

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const run = (assignee: string | null, options: { createUsers?: boolean; update?: boolean } = {}) =>
    importJiraTickets(
      {
        workspace: { id: workspace.id },
        ctx: { userId: owner.id },
        createUsers: options.createUsers ?? true,
        update: options.update,
      } as Parameters<typeof importJiraTickets>[0],
      { tickets: [source(assignee)], warnings: [], sprints: [] } as unknown as Parameters<typeof importJiraTickets>[1],
    );
  const ticket = async () => (await db.select().from(tickets))[0];
  return { owner, workspace, run, ticket };
}

describe("demo dataset", () => {
  it("names only the shared people in import.csv", () => {
    const [header = [], ...rows] = parseCsv(readFileSync("scripts/jira-dataset/import.csv", "utf8"));
    const column = (name: string) => rows.map((row) => row[header.indexOf(name)] ?? "");
    expect(new Set(PEOPLE).size).toBe(12);
    expect(column("reporter").filter((value) => !PEOPLE.includes(value))).toEqual([]);
    expect(column("assignee").filter((value) => value && !PEOPLE.includes(value))).toEqual([]);
    expect(column("ticket key").filter((value) => !value.startsWith("SRCN-"))).toEqual([]);
  });

  it("imports seeded people as active assignees who watch the ticket", async () => {
    const { workspace, run, ticket } = await setup();
    await seedPeople(workspace.id);
    await run(PEOPLE[0] as string);

    const row = await ticket();
    const [person] = await db
      .select()
      .from(users)
      .where(eq(users.id, row?.assigneeId ?? ""));
    expect(person?.name).toBe(PEOPLE[0]);
    expect(person?.deactivatedAt).toBeNull();
    const watchers = await db
      .select()
      .from(ticketWatchers)
      .where(eq(ticketWatchers.userId, person?.id ?? ""));
    expect(watchers).toHaveLength(1);
  });

  it("leaves an unresolved assignee empty instead of using the operator", async () => {
    const { run, ticket } = await setup();
    const outcome = await run("Nobody Known", { createUsers: false });

    expect((await ticket())?.assigneeId).toBeNull();
    expect(outcome.warnings.map((warning) => warning.code)).toContain("assignee.unresolved");
  });

  it("does not assign an account outside the workspace", async () => {
    const { workspace, run, ticket } = await setup();
    await db.insert(users).values({ email: "out.sider@imported.test", name: "Out Sider" });
    await run("Out Sider");

    expect((await ticket())?.assigneeId).toBeNull();
    expect(await db.select().from(memberships).where(eq(memberships.workspaceId, workspace.id))).toHaveLength(1);
  });

  it("updates the assignee on re-import", async () => {
    const { workspace, run, ticket } = await setup();
    await seedPeople(workspace.id);
    await run(null);
    expect((await ticket())?.assigneeId).toBeNull();

    await run(PEOPLE[1] as string, { update: true });
    expect((await ticket())?.assigneeId).not.toBeNull();

    await run("Nobody Known", { update: true, createUsers: false });
    expect((await ticket())?.assigneeId).not.toBeNull();

    await run(null, { update: true });
    expect((await ticket())?.assigneeId).toBeNull();
  });
});
