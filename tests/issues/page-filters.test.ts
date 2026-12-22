import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBaseline, diffBaseline } from "@/lib/issues/baselines";
import { buildPageFilters } from "@/lib/issues/page-filters";
import { countIssues, listIssuesPage } from "@/lib/issues/read-model";
import type { Ctx } from "@/lib/permissions/can";
import { attachLabel, createIssue, createLabel } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const issue = (title: string, extra: Partial<Parameters<typeof createIssue>[0]> = {}) =>
    createIssue({ projectId: project.id, reporterId: owner.id, title, ...extra });
  return { owner, member, workspace, project, issue, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member") };
}

/** Titles from the list, after checking the count agrees. */
async function search(s: Awaited<ReturnType<typeof setup>>, q: string) {
  const { filters } = await buildPageFilters(s.ownerCtx, s.workspace.id, "ENG", { q }, { jql: true });
  const page = await listIssuesPage(s.ownerCtx, s.workspace.id, "ENG", filters);
  expect(await countIssues(s.ownerCtx, s.workspace.id, "ENG", filters)).toBe(page.items.length);
  return page.items.map((row) => row.title).sort();
}

beforeEach(async () => {
  await resetTestDb();
});

describe("buildPageFilters", () => {
  it("ignores malformed values and keeps JQL off without the opt-in", async () => {
    const s = await setup();
    const { filters } = await buildPageFilters(s.ownerCtx, s.workspace.id, "ENG", {
      q: "status:todo",
      assignee: "nobody",
      sprint: "x",
      label: "y",
      parent: "z",
      dueFrom: "2027-02-31",
      priorities: "urgent",
    });
    expect(filters.search).toBe("status:todo");
    expect(filters.jql).toBeUndefined();
    expect([filters.assigneeId, filters.sprintId, filters.labelIds, filters.parentId, filters.dueFrom, filters.priorities]).toEqual(
      Array(6).fill(undefined),
    );
  });

  it("runs JQL with text, and matches nothing for an unknown name", async () => {
    const s = await setup();
    const login = await s.issue("Login page", { status: "in_progress", priority: "high" });
    await s.issue("Login docs");
    const label = await createLabel({ projectId: s.project.id, name: "api" });
    await attachLabel(login.id, label.id);

    expect(await search(s, 'status:"In progress" login')).toEqual(["Login page"]);
    expect(await search(s, "label:api priority:high")).toEqual(["Login page"]);
    expect(await search(s, `key:ENG-${login.number}`)).toEqual(["Login page"]);
    expect(await search(s, "status:nope")).toEqual([]);
  });

  it("keeps assignee:me pinned to the baseline's creator", async () => {
    const s = await setup();
    await s.issue("Mine", { assigneeId: s.member.id });
    await s.issue("Theirs", { assigneeId: s.owner.id });
    const { filters } = await buildPageFilters(s.memberCtx, s.workspace.id, "ENG", { q: "assignee:me" }, { jql: true });
    const baseline = await createBaseline(s.memberCtx, s.workspace.id, "ENG", "Mine", filters);
    const diff = await diffBaseline(s.ownerCtx, s.workspace.id, "ENG", baseline.id);
    expect([baseline.itemCount, diff.currentCount, diff.added.length, diff.removed.length]).toEqual([1, 1, 0, 0]);
  });
});
