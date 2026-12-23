import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { comments } from "@/db/schema/comments";
import { issues } from "@/db/schema/issues";
import { labels, projectFields } from "@/db/schema/projects";
import { dryRunConditions } from "@/lib/automations/runs";
import { createRule } from "@/lib/automations/service";
import { create as createComment } from "@/lib/comments/mutations";
import { ValidationError } from "@/lib/errors";
import { create } from "@/lib/issues/create";
import { linkIssue } from "@/lib/issues/links";
import { getByKey } from "@/lib/issues/read-model";
import { addLabel, update } from "@/lib/issues/update";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const rule = (trigger: string, conditions: unknown[], actions: unknown[]) =>
    createRule(ctx, workspace.id, { name: trigger, trigger, conditions, actions });
  const issue = (title: string, extra: Record<string, unknown> = {}) =>
    create(ctx, workspace.id, { projectKey: "ENG", title, type: "task", ...extra });
  const priority = async (key: string) => (await getByKey(ctx, workspace.id, key)).priority;
  return { owner, workspace, project, ctx, rule, issue, priority };
}

const RAISE = [{ type: "set_field", field: "priority", value: "highest" }];
const watching = (field: string) => [{ field: "changedField", op: "eq", value: field }];

beforeEach(async () => {
  await resetTestDb();
});

describe("issue.field_changed", () => {
  it("fires for the watched field only", async () => {
    const { workspace, ctx, rule, issue, priority } = await setup();
    await rule("issue.field_changed", watching("dueDate"), RAISE);
    const { key } = await issue("Watched");
    await update(ctx, workspace.id, key, { title: "Renamed" });
    expect(await priority(key)).toBe("medium");
    await update(ctx, workspace.id, key, { dueDate: "2027-01-15" });
    expect(await priority(key)).toBe("highest");
  });

  it("rolls up the parent estimate when a subtask estimate is edited", async () => {
    const { workspace, ctx, rule, issue } = await setup();
    await rule("issue.field_changed", watching("estimate"), [{ type: "rollup_estimate" }]);
    const parent = await issue("Parent");
    const child = await issue("Child", { type: "subtask", parentId: parent.id });
    await update(ctx, workspace.id, child.key, { estimate: 5 });
    const [row] = await db.select({ estimate: issues.estimate }).from(issues).where(eq(issues.id, parent.id));
    expect(Number(row?.estimate)).toBe(5);
  });

  it("sees label and custom-field edits, which leave the issue row untouched", async () => {
    const { workspace, project, ctx, rule, issue, priority } = await setup();
    const [label] = await db.insert(labels).values({ projectId: project.id, name: "urgent", color: "red" }).returning();
    const [field] = await db
      .insert(projectFields)
      .values({ projectId: project.id, key: "env", label: "Env", kind: "text", rank: "a0" })
      .returning();
    if (!label || !field) throw new Error("fixtures");
    await rule("issue.field_changed", watching("label"), RAISE);
    await rule("issue.field_changed", watching("custom:env"), [{ type: "add_comment", body: "env changed" }]);
    const labelled = await issue("Labelled");
    await addLabel(ctx, workspace.id, labelled.key, label.id);
    expect(await priority(labelled.key)).toBe("highest");
    const custom = await issue("Custom");
    await update(ctx, workspace.id, custom.key, { customFields: { [field.id]: "prod" } });
    expect(await db.select().from(comments).where(eq(comments.issueId, custom.id))).toHaveLength(1);
  });

  it("does not fire for a status-only change", async () => {
    const { workspace, ctx, rule, issue, priority } = await setup();
    await rule("issue.field_changed", [], RAISE);
    const { key } = await issue("Moved");
    await update(ctx, workspace.id, key, { status: "in_progress" });
    expect(await priority(key)).toBe("medium");
  });
});

describe("comment.added", () => {
  it("matches author and text, and the rule's own comment does not fire it again", async () => {
    const { owner, workspace, ctx, rule, issue } = await setup();
    await rule(
      "comment.added",
      [
        { field: "commentAuthor", op: "eq", value: owner.id },
        { field: "commentText", op: "contains", value: "help" },
      ],
      [{ type: "add_comment", body: "help is coming" }],
    );
    const { id, key } = await issue("Commented");
    await createComment(ctx, workspace.id, key, { body: "all good" });
    await createComment(ctx, workspace.id, key, { body: "need help" });
    expect(await db.select().from(comments).where(eq(comments.issueId, id))).toHaveLength(3);
    expect(await db.select().from(automationRuns)).toHaveLength(1);
  });
});

describe("issue.linked", () => {
  it("fires once, for the issue the link was added from", async () => {
    const { workspace, ctx, rule, issue, priority } = await setup();
    await rule("issue.linked", [], RAISE);
    const source = await issue("Source");
    const target = await issue("Target");
    const detail = await linkIssue(ctx, workspace.id, source.key, target.key, "blocks");
    expect(detail.priority).toBe("highest");
    expect(await priority(target.key)).toBe("medium");
  });
});

describe("event conditions", () => {
  it("are rejected on other triggers and left out of dry runs", async () => {
    const { workspace, ctx, rule, issue } = await setup();
    await expect(rule("issue.created", watching("title"), RAISE)).rejects.toThrow(ValidationError);
    await issue("One");
    const result = await dryRunConditions(ctx, workspace.id, watching("title"));
    expect(result).toMatchObject({ matched: 1, skippedEvent: true });
  });
});
