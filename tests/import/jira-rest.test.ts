import type { AddressInfo } from "node:net";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { comments } from "@/db/schema/comments";
import { issueLinks, issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { sprintIssueHistory, sprints } from "@/db/schema/sprints";
import { importJiraIssues } from "@/lib/import/import-jira";
import { type AtlassianClient, createAtlassianClient } from "@/lib/import/sources/atlassian";
import { readJiraRest } from "@/lib/import/sources/jira-rest";
import type { Ctx } from "@/lib/permissions/can";
import { ensureBucket } from "@/lib/storage/s3";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";
import { createMockAtlassianServer } from "./mock-atlassian/server";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const FIXTURES = path.resolve("tests/import/fixtures/demo/small");

describe("Jira REST reader and import", () => {
  let server: Awaited<ReturnType<typeof createMockAtlassianServer>>;
  let client: AtlassianClient;

  beforeAll(async () => {
    await ensureBucket();
    server = await createMockAtlassianServer({ fixturesDir: FIXTURES });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;
    client = createAtlassianClient({ baseUrl: `http://127.0.0.1:${port}`, sleep: async () => undefined });
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  beforeEach(async () => {
    await resetTestDb();
  });

  it("pages through the project and converts ADF, comments, links and attachments", async () => {
    const result = await readJiraRest(client, "ENG", { storyPointsField: "customfield_10016", pageSize: 10 });
    expect(result.projectKey).toBe("ENG");
    expect(result.issues).toHaveLength(25);

    const first = result.issues[0];
    expect(first?.descriptionJson).toMatchObject({ type: "doc" });
    expect(first?.descriptionText?.length).toBeGreaterThan(0);

    const withComments = result.issues.find((issue) => (issue.commentDetails?.length ?? 0) > 0);
    expect(withComments?.commentDetails?.[0]?.author?.displayName).toBeTruthy();
    expect(withComments?.commentDetails?.[0]?.bodyText).toBeTruthy();

    const withLinks = result.issues.find((issue) => (issue.links?.length ?? 0) > 0);
    expect(withLinks?.links?.[0]?.targetKey).toMatch(/^ENG-\d+$/);

    const withAttachments = result.issues.find((issue) => (issue.attachments?.length ?? 0) > 0);
    expect(withAttachments?.attachments?.[0]?.bytes.length).toBeGreaterThan(0);
  });

  it("imports sprints with state, dates and history rows", async () => {
    const owner = await createUser({ name: "Sprint Owner", email: "sprint-owner@example.test" });
    const workspace = await createWorkspace({ ownerId: owner.id, slug: "sprint-import" });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const result = await readJiraRest(client, "ENG", { includeSprints: true });
    expect(result.sprints).toHaveLength(2);
    expect(result.issues.filter((issue) => issue.sprintExternalId).length).toBe(25);
    const outcome = await importJiraIssues(
      { ctx, workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name }, update: false },
      result,
    );
    expect(outcome.failed).toBe(0);
    expect(outcome.counts.sprints).toBe(2);
    expect(outcome.counts.sprintHistory).toBe(25);
    const rows = await db.select().from(sprints);
    expect(rows.map((row) => row.state).sort()).toEqual(["active", "completed"]);
    const history = await db.select().from(sprintIssueHistory);
    expect(history).toHaveLength(25);
  });

  it("--update imports only new comments", async () => {
    const owner = await createUser({ name: "Update Owner", email: "update-owner@example.test" });
    const workspace = await createWorkspace({ ownerId: owner.id, slug: "update-import" });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const target = { id: workspace.id, slug: workspace.slug, name: workspace.name };
    const base = await readJiraRest(client, "ENG", { includeAttachments: false, includeLinks: false });

    await importJiraIssues({ ctx, workspace: target, update: false }, base);
    const before = (await db.select().from(comments)).length;

    const first = base.issues[0] as (typeof base.issues)[number];
    const withNew = {
      ...base,
      issues: [
        {
          ...first,
          commentDetails: [
            ...(first.commentDetails ?? []),
            {
              externalId: "new-comment",
              bodyJson: { type: "doc", content: [] },
              bodyText: "a new comment",
              createdAt: "2026-12-01T00:00:00Z",
            },
          ],
        },
        ...base.issues.slice(1),
      ],
    };
    const outcome = await importJiraIssues({ ctx, workspace: target, update: true }, withNew);
    expect(outcome.counts.comments).toBe(1);
    expect((await db.select().from(comments)).length).toBe(before + 1);
  });

  it("imports the REST data preserving rich text, comments, links and files", async () => {
    const owner = await createUser({ name: "Rest Owner", email: "rest-owner@example.test" });
    const workspace = await createWorkspace({ ownerId: owner.id, slug: "rest-import" });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const result = await readJiraRest(client, "ENG", { storyPointsField: "customfield_10016" });
    const outcome = await importJiraIssues(
      { ctx, workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name }, update: false },
      result,
    );

    expect(outcome.failed).toBe(0);
    expect(outcome.created).toBe(25);
    expect(outcome.counts.comments).toBeGreaterThan(0);
    expect(outcome.counts.links).toBeGreaterThan(0);
    expect(outcome.counts.attachments).toBeGreaterThan(0);

    const [project] = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id));
    const rows = await db
      .select()
      .from(issues)
      .where(eq(issues.projectId, project?.id ?? ""));
    expect(rows).toHaveLength(25);
    expect(rows.some((row) => row.descriptionJson !== null)).toBe(true);
    expect(await db.select().from(comments)).not.toHaveLength(0);
    expect(await db.select().from(issueLinks)).not.toHaveLength(0);
    expect(await db.select().from(attachments)).not.toHaveLength(0);
  });
});
