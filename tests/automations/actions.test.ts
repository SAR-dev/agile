import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns, webhookDeliveries, webhookSubscriptions } from "@/db/schema/api";
import { issueLinks, issues, issueWatchers } from "@/db/schema/issues";
import { notifications } from "@/db/schema/notifications";
import { labels, projectMembers } from "@/db/schema/projects";
import { createRule, updateRule } from "@/lib/automations/service";
import { ValidationError } from "@/lib/errors";
import { create } from "@/lib/issues/create";
import { getByKey } from "@/lib/issues/read-model";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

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
  const rule = (actions: unknown[], trigger = "issue.created", conditions: unknown[] = [{ field: "type", op: "eq", value: "story" }]) =>
    createRule(ctx, workspace.id, { name: "rule", trigger, conditions, actions });
  const issue = (title: string, extra: Record<string, unknown> = {}) =>
    create(ctx, workspace.id, { projectKey: "ENG", title, type: "story", ...extra });
  const outcomes = async () => {
    const [run] = await db.select().from(automationRuns).where(eq(automationRuns.workspaceId, workspace.id));
    return (run?.detail as { actions: { type: string; ok: boolean; error?: string }[] } | undefined)?.actions ?? [];
  };
  return { owner, workspace, project, ctx, rule, issue, outcomes };
}

const subtask = (title: string) => ({ type: "create_issue", issueType: "subtask", title, asSubtask: true });
const SLACK = "https://hooks.slack.com/services/T000/B000/abcd";

beforeEach(async () => {
  await resetTestDb();
});

describe("create_issue and notify", () => {
  it("gives a new story three subtasks and notifies the assignee, without email", async () => {
    const { owner, workspace, rule, issue, outcomes } = await setup();
    await rule([subtask("Design"), subtask("Build"), subtask("Test"), { type: "notify", to: "assignee", message: "Subtasks are ready" }]);
    const started = performance.now();
    const story = await issue("Checkout", { assigneeId: owner.id });
    console.info(`create with 3 subtasks and a notification: ${Math.round(performance.now() - started)} ms`);
    const children = await db.select().from(issues).where(eq(issues.parentId, story.id));
    expect(children.map((row) => row.title).sort()).toEqual(["Build", "Design", "Test"]);
    const notices = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.workspaceId, workspace.id), eq(notifications.type, "automation")));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ userId: owner.id, issueId: story.id, emailPending: false });
    expect((await outcomes()).every((outcome) => outcome.ok)).toBe(true);
  });

  it("does not let an issue created by a rule trigger rules", async () => {
    const { workspace, rule, issue } = await setup();
    await rule([{ type: "create_issue", issueType: "story", title: "Follow-up" }]);
    await issue("First");
    const rows = await db.select({ title: issues.title }).from(issues);
    expect(rows.map((row) => row.title).sort()).toEqual(["First", "Follow-up"]);
    expect(await db.select().from(automationRuns).where(eq(automationRuns.workspaceId, workspace.id))).toHaveLength(1);
  });

  it("drops recipients who cannot view the issue and records the failure", async () => {
    const { owner, workspace, project, rule, issue, outcomes } = await setup();
    const outsider = await createUser();
    const { memberships } = await import("@/db/schema/workspaces");
    await db.insert(memberships).values({ workspaceId: workspace.id, userId: outsider.id, role: "member" });
    // Listing anyone restricts the project to the listed people.
    await db.insert(projectMembers).values({ projectId: project.id, userId: owner.id, role: "lead" });
    await rule([{ type: "notify", to: outsider.id, message: "secret" }]);
    await issue("Restricted");
    expect(await db.select().from(notifications).where(eq(notifications.userId, outsider.id))).toHaveLength(0);
    expect(await outcomes()).toMatchObject([{ type: "notify", ok: false }]);
  });

  it("notifies watchers", async () => {
    const { owner, rule, issue } = await setup();
    await rule([{ type: "notify", to: "watchers", message: "New story" }]);
    const story = await issue("Watched");
    expect(await db.select().from(issueWatchers).where(eq(issueWatchers.issueId, story.id))).toHaveLength(1);
    expect(await db.select().from(notifications).where(eq(notifications.userId, owner.id))).toHaveLength(1);
  });
});

describe("labels, fields, links and chat", () => {
  it("adds and removes a label by name, and records a label the project lacks", async () => {
    const { workspace, project, ctx, rule, issue, outcomes } = await setup();
    await db.insert(labels).values({ projectId: project.id, name: "Urgent", color: "red" });
    await rule([
      { type: "add_label", label: "urgent" },
      { type: "add_label", label: "missing" },
    ]);
    const story = await issue("Labelled");
    expect((await getByKey(ctx, workspace.id, story.key)).labels.map((label) => label.name)).toEqual(["Urgent"]);
    expect((await outcomes()).map((outcome) => outcome.ok)).toEqual([true, false]);
    await rule([{ type: "remove_label", label: "Urgent" }], "issue.status_changed", []);
    const { update } = await import("@/lib/issues/update");
    await update(ctx, workspace.id, story.key, { status: "done" });
    expect((await getByKey(ctx, workspace.id, story.key)).labels).toEqual([]);
  });

  it("sets title, description, start date and estimate", async () => {
    const { workspace, ctx, rule, issue } = await setup();
    await rule([
      { type: "set_field", field: "title", value: "Renamed" },
      { type: "set_field", field: "description", value: "Template text" },
      { type: "set_field", field: "startDate", value: "2027-01-05" },
      { type: "set_field", field: "estimate", value: 3 },
    ]);
    const story = await issue("Original");
    const detail = await getByKey(ctx, workspace.id, story.key);
    expect(detail).toMatchObject({ title: "Renamed", startDate: "2027-01-05" });
    const [row] = await db.select().from(issues).where(eq(issues.id, story.id));
    expect(row).toMatchObject({ descriptionText: "Template text", estimate: "3.0" });
  });

  it("links the issue the rule created to an existing one", async () => {
    const { rule, issue, outcomes } = await setup();
    const target = await issue("Target", { type: "task" });
    await rule([
      { type: "create_issue", issueType: "task", title: "Prepare" },
      { type: "link_issue", source: "created", relation: "blocks", targetKey: target.key },
    ]);
    await issue("Trigger");
    expect((await outcomes()).every((outcome) => outcome.ok)).toBe(true);
    const links = await db.select().from(issueLinks);
    expect(links).toMatchObject([{ targetIssueId: target.id, type: "blocks" }]);
  });

  it("queues a chat message for the chosen subscription only", async () => {
    const { owner, workspace, rule, issue } = await setup();
    const [channel] = await db
      .insert(webhookSubscriptions)
      .values({ workspaceId: workspace.id, url: SLACK, events: ["page.published"], secret: "x", createdBy: owner.id })
      .returning();
    await rule([{ type: "send_chat_message", subscriptionId: channel?.id, message: "Ship it" }]);
    const story = await issue("Chat");
    const deliveries = await db.select().from(webhookDeliveries);
    expect(deliveries).toMatchObject([{ event: "automation.message", payload: { issueKey: story.key, message: "Ship it" } }]);
  });
});

describe("validation on save", () => {
  it("rejects incomplete settings, outsiders and unknown channels", async () => {
    const { rule } = await setup();
    const stranger = await createUser();
    for (const action of [
      { type: "create_issue", issueType: "task" },
      { type: "create_issue", issueType: "subtask", title: "No parent" },
      { type: "notify", to: stranger.id, message: "hi" },
      { type: "send_chat_message", subscriptionId: stranger.id, message: "hi" },
      { type: "link_issue", source: "created", targetKey: "ENG-1" },
      { type: "set_field", field: "estimate", value: "lots" },
    ]) {
      await expect(rule([action])).rejects.toBeInstanceOf(ValidationError);
    }
  });

  it("lets a rule be paused after its chat channel is deleted", async () => {
    const { owner, workspace, ctx, rule } = await setup();
    const [channel] = await db
      .insert(webhookSubscriptions)
      .values({ workspaceId: workspace.id, url: SLACK, events: ["*"], secret: "x", createdBy: owner.id })
      .returning();
    const saved = await rule([{ type: "send_chat_message", subscriptionId: channel?.id, message: "hi" }]);
    await db.delete(webhookSubscriptions).where(eq(webhookSubscriptions.workspaceId, workspace.id));
    await expect(updateRule(ctx, workspace.id, saved.id, { enabled: false })).resolves.toMatchObject({ enabled: false });
  });
});
