import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { issueChecklistItems, issueEvents, issues } from "@/db/schema/issues";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  addChecklistItem,
  listChecklist,
  moveChecklistItem,
  removeChecklistItem,
  renameChecklistItem,
  setChecklistItemDone,
} from "@/lib/issues/checklists";
import { cloneIssue } from "@/lib/issues/clone";
import { create } from "@/lib/issues/create";
import { getByKey, listIssues } from "@/lib/issues/read-model";
import type { Ctx } from "@/lib/permissions/can";
import { createChecklistItem, createIssue } from "../factories/issues";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const issue = await createIssue({ projectId: project.id, reporterId: owner.id, title: "Checklist issue", number: 1 });
  const other = await createIssue({ projectId: project.id, reporterId: owner.id, title: "Other issue", number: 2 });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    project,
    issue,
    issueKey: `ENG-${issue.number}`,
    otherKey: `ENG-${other.number}`,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    ctxFor,
  };
}

async function checklistEvents() {
  return db.select().from(issueEvents).where(eq(issueEvents.type, "checklist_changed")).orderBy(asc(issueEvents.id));
}

beforeEach(async () => {
  await resetTestDb();
});

describe("issue checklists (B11)", () => {
  it("adds items in order, then toggles, renames, moves and removes with events", async () => {
    const s = await setup();
    const afterFirst = await addChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, "  Write code  ");
    expect(afterFirst).toEqual([{ id: afterFirst[0]?.id, label: "Write code", done: false }]);
    const afterSecond = await addChecklistItem(s.ownerCtx, s.workspace.id, s.issueKey, "Ship it");
    expect(afterSecond.map((item) => item.label)).toEqual(["Write code", "Ship it"]);
    const first = afterSecond[0];
    const second = afterSecond[1];
    if (!first || !second) throw new Error("setup failed");

    const toggled = await setChecklistItemDone(s.memberCtx, s.workspace.id, s.issueKey, first.id, true);
    expect(toggled[0]?.done).toBe(true);

    const renamed = await renameChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, second.id, "Ship it Friday");
    expect(renamed.map((item) => item.label)).toEqual(["Write code", "Ship it Friday"]);

    const moved = await moveChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, second.id, "up");
    expect(moved.map((item) => item.label)).toEqual(["Ship it Friday", "Write code"]);

    const afterRemove = await removeChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, first.id);
    expect(afterRemove.map((item) => item.label)).toEqual(["Ship it Friday"]);
    expect(await listChecklist(s.ownerCtx, s.workspace.id, s.issueKey)).toEqual(afterRemove);

    const events = await checklistEvents();
    expect(events.map((event) => event.payload.action)).toEqual(["added", "added", "toggled", "updated", "moved", "removed"]);
    expect(events.at(-1)?.payload).toMatchObject({ label: "Write code", done: true });
  });

  it("exposes the ordered items and rollup counts on detail and summaries", async () => {
    const s = await setup();
    await addChecklistItem(s.ownerCtx, s.workspace.id, s.issueKey, "One");
    const listed = await addChecklistItem(s.ownerCtx, s.workspace.id, s.issueKey, "Two");
    const two = listed[1];
    if (!two) throw new Error("setup failed");
    await setChecklistItemDone(s.ownerCtx, s.workspace.id, s.issueKey, two.id, true);

    const detail = await getByKey(s.ownerCtx, s.workspace.id, s.issueKey);
    expect(detail.checklist.map((item) => [item.label, item.done])).toEqual([
      ["One", false],
      ["Two", true],
    ]);
    expect(detail).toMatchObject({ checklistDone: 1, checklistTotal: 2 });

    const summaries = await listIssues(s.ownerCtx, s.workspace.id, "ENG");
    expect(summaries.find((row) => row.id === s.issue.id)).toMatchObject({ checklistDone: 1, checklistTotal: 2 });
    expect(summaries.find((row) => row.key === s.otherKey)).toMatchObject({ checklistDone: 0, checklistTotal: 0 });
  });

  it("seeds items at creation and copies them on clone with done states", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Template shaped",
      type: "task",
      checklist: [{ label: "First", done: true }, { label: "Second" }],
    });
    expect(created.checklist.map((item) => [item.label, item.done])).toEqual([
      ["First", true],
      ["Second", false],
    ]);
    expect(created).toMatchObject({ checklistDone: 1, checklistTotal: 2 });

    const cloned = await cloneIssue(s.memberCtx, s.workspace.id, created.key);
    expect(cloned.checklist.map((item) => [item.label, item.done])).toEqual([
      ["First", true],
      ["Second", false],
    ]);
    expect(cloned.checklist.map((item) => item.id)).not.toEqual(created.checklist.map((item) => item.id));
  });

  it("treats moves past either end and same-value edits as event-free no-ops", async () => {
    const s = await setup();
    const items = await addChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, "Only step");
    const only = items[0];
    if (!only) throw new Error("setup failed");

    expect(await moveChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, only.id, "up")).toEqual(items);
    expect(await moveChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, only.id, "down")).toEqual(items);
    expect(await renameChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, only.id, "Only step")).toEqual(items);
    expect(await setChecklistItemDone(s.memberCtx, s.workspace.id, s.issueKey, only.id, false)).toEqual(items);
    expect(await checklistEvents()).toHaveLength(1);
  });

  it("rejects outsiders and cross-issue item ids as not found, writing nothing", async () => {
    const s = await setup();
    const items = await addChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, "Mine");
    const item = items[0];
    if (!item) throw new Error("setup failed");
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };

    await expect(addChecklistItem(outsiderCtx, s.workspace.id, s.issueKey, "Sneak")).rejects.toBeInstanceOf(NotFoundError);
    await expect(setChecklistItemDone(outsiderCtx, s.workspace.id, s.issueKey, item.id, true)).rejects.toBeInstanceOf(NotFoundError);
    await expect(renameChecklistItem(s.memberCtx, s.workspace.id, s.otherKey, item.id, "Hijack")).rejects.toBeInstanceOf(NotFoundError);
    await expect(removeChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, crypto.randomUUID())).rejects.toBeInstanceOf(NotFoundError);

    expect(await listChecklist(s.ownerCtx, s.workspace.id, s.issueKey)).toEqual([{ id: item.id, label: "Mine", done: false }]);
    expect(await checklistEvents()).toHaveLength(1);
  });

  it("rejects blank and over-long labels before writing", async () => {
    const s = await setup();
    await expect(addChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, "   ")).rejects.toBeInstanceOf(ValidationError);
    await expect(addChecklistItem(s.memberCtx, s.workspace.id, s.issueKey, "x".repeat(501))).rejects.toBeInstanceOf(ValidationError);
    expect(await db.select().from(issueChecklistItems)).toHaveLength(0);
    expect(await checklistEvents()).toHaveLength(0);
  });

  it("cascades checklist items when the issue row is deleted (raw SQL/FK check)", async () => {
    const s = await setup();
    await createChecklistItem({ issueId: s.issue.id, label: "Raw step" });
    expect(await db.select().from(issueChecklistItems)).toHaveLength(1);
    await db.delete(issues).where(eq(issues.id, s.issue.id));
    expect(await db.select().from(issueChecklistItems)).toHaveLength(0);
  });
});
