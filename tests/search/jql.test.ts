import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import type { Ctx } from "@/lib/permissions/can";
import { createField } from "@/lib/projects/fields";
import { globalSearch } from "@/lib/search/service";
import { resetTestDb } from "../factories/test-db";
import { attachLabel, createLabel, createSprint, createTicket } from "../factories/tickets";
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
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  return { owner, member, workspace, project, ownerCtx };
}

const titles = (hits: { tickets: { title: string }[] }) => hits.tickets.map((hit) => hit.title).sort();

beforeEach(async () => {
  await resetTestDb();
});

describe("globalSearch JQL-lite", () => {
  it("filters by type, category, status, assignee:me and label", async () => {
    const s = await setup();
    const label = await createLabel({ projectId: s.project.id, name: "urgent" });
    const bug = await createTicket({
      projectId: s.project.id,
      reporterId: s.owner.id,
      title: "Login bug",
      type: "bug",
      status: "in_progress",
      assigneeId: s.owner.id,
    });
    await attachLabel(bug.id, label.id);
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Login task", type: "task", status: "done" });

    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "type:bug" }))).toEqual(["Login bug"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "category:doing" }))).toEqual(["Login bug"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "status:done" }))).toEqual(["Login task"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "assignee:me" }))).toEqual(["Login bug"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "label:urgent" }))).toEqual(["Login bug"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "type:bug login" }))).toEqual(["Login bug"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "type:bug category:done" }))).toEqual([]);
  });

  it("filters by sprint state, due windows, ticket key and custom fields", async () => {
    const s = await setup();
    const sprint = await createSprint({ projectId: s.project.id, name: "Sprint 7" });
    await db.update(sprints).set({ state: "active" }).where(eq(sprints.id, sprint.id));
    const severity = await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Severity", kind: "select", options: ["High", "Low"] });

    const { create } = await import("@/lib/tickets/create");
    const created = await create(s.ownerCtx, s.workspace.id, {
      title: "Fielded ticket",
      projectKey: "ENG",
      type: "task",
      sprintId: sprint.id,
      dueDate: "2020-01-01",
      customFields: { [severity.id]: "High" },
    });

    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "sprint:active" }))).toEqual(["Fielded ticket"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "due:overdue" }))).toEqual(["Fielded ticket"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: `key:${created.key}` }))).toEqual(["Fielded ticket"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "field_severity:High" }))).toEqual(["Fielded ticket"]);
    // Custom field text values match case-insensitively.
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "field_severity:hIgH" }))).toEqual(["Fielded ticket"]);
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "field_severity:Low" }))).toEqual([]);
  });

  it("treats unknown keys as full text", async () => {
    const s = await setup();
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "weird:thing happens" });
    await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "ordinary happens" });
    expect(titles(await globalSearch(s.ownerCtx, s.workspace.id, { q: "weird:thing" }))).toEqual(["weird:thing happens"]);
  });
});
