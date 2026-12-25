import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { automationRuns } from "@/db/schema/api";
import { comments } from "@/db/schema/comments";
import { tickets } from "@/db/schema/tickets";
import { memberships } from "@/db/schema/workspaces";
import { executeRuleActions } from "@/lib/automations/engine";
import { matchesConditions } from "@/lib/automations/evaluate";
import { changedRuleFields, fromActionRows, fromConditionRows, toActionRows, toConditionRows } from "@/lib/automations/form";
import { dryRunConditions } from "@/lib/automations/runs";
import { createRule, normalizeActions, normalizeConditions } from "@/lib/automations/service";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { linkTicket } from "@/lib/tickets/links";
import { getByKey } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/jobs/boss", () => ({ sendJob: vi.fn() }));

type Step = { type: string; ok: boolean; info?: string; count?: number; ticketKey?: string; error?: string };

async function setup() {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const rule = (actions: unknown[], trigger = "manual", conditions: unknown[] = []) =>
    createRule(ctx, workspace.id, { name: "rule", trigger, conditions, actions });
  const ticket = (title: string, extra: Record<string, unknown> = {}) =>
    create(ctx, workspace.id, { projectKey: "ENG", title, type: "story", ...extra });
  const child = (parentId: string, title: string) => ticket(title, { type: "subtask", parentId });
  /** Runs a manual rule on one ticket and returns its steps. */
  const run = async (key: string, actions: unknown[]) => {
    const view = await rule(actions);
    const detail = await getByKey(ctx, workspace.id, key);
    const row = { ...view, workspaceId: workspace.id } as unknown as Parameters<typeof executeRuleActions>[1];
    return executeRuleActions(workspace.id, row, detail) as Promise<Step[]>;
  };
  const bodies = async (ticketId: string) =>
    (await db.select().from(comments).where(eq(comments.ticketId, ticketId))).map((row) => row.bodyText).sort();
  const lastRun = async () => (await db.select().from(automationRuns)).at(-1);
  return { owner, workspace, ctx, rule, ticket, child, run, bodies, lastRun };
}

const comment = (body: string) => ({ type: "add_comment", body });
const priority = (value: string) => ({ field: "priority", op: "eq", value });
const loop = (target: string, actions: unknown[]) => ({ type: "for_each", target, actions });
const when = (conditions: unknown[], then: unknown[], otherwise: unknown[] = []) => ({
  type: "if",
  conditions,
  then,
  else: otherwise,
});

beforeEach(async () => {
  await resetTestDb();
});

describe("any groups and limits", () => {
  const facts = { priority: "high", labels: ["urgent"], labelIds: [], custom: {} } as unknown as Parameters<typeof matchesConditions>[0];
  const group = { any: [priority("highest"), { field: "label", op: "eq", value: "urgent" }] };

  it("needs one of a group and all of the list", () => {
    expect(matchesConditions(facts, normalizeConditions([group]))).toBe(true);
    expect(matchesConditions(facts, normalizeConditions([group, priority("low")]))).toBe(false);
    expect(matchesConditions(facts, normalizeConditions([{ any: [priority("low")] }]))).toBe(false);
  });

  it("rejects empty or nested groups, scan fields and a third level", () => {
    for (const bad of [{ any: [] }, { any: [group] }, { any: [{ field: "dueWithinDays", op: "eq", value: 1 }] }]) {
      expect(() => normalizeConditions([bad])).toThrow(ValidationError);
    }
    const two = loop("parent", [when([priority("low")], [comment("x")])]);
    expect(() => normalizeActions([two])).not.toThrow();
    expect(() => normalizeActions([loop("subtasks", [two])])).toThrow(/2 levels/);
    expect(() => normalizeActions([loop("siblings", [comment("x")])])).toThrow(/target/);
  });

  it("counts nested entries against the 20-item limits", () => {
    const many = (count: number) => Array.from({ length: count }, () => comment("x"));
    expect(() => normalizeActions([loop("parent", many(19))])).not.toThrow();
    expect(() => normalizeActions([loop("parent", many(20))])).toThrow(/20 actions/);
    const conditions = Array.from({ length: 21 }, () => priority("low"));
    expect(() => normalizeConditions([{ any: conditions }])).toThrow(/20 conditions/);
    expect(() => normalizeActions([when(conditions, [comment("x")])])).toThrow(/20 conditions/);
  });

  it("checks what is inside a block when the rule is saved", async () => {
    const { rule } = await setup();
    await expect(rule([loop("parent", [comment("{{nope}}")])])).rejects.toThrow(/placeholder/);
    const event = { field: "commentText", op: "contains", value: "x" };
    await expect(rule([when([event], [comment("x")])], "ticket.created")).rejects.toThrow(/commentText/);
  });

  it("round-trips groups and blocks through the builder", () => {
    const conditions = normalizeConditions([group, priority("low")]);
    const actions = normalizeActions([
      when([group], [loop("linked", [{ type: "call_webhook", event: "e", payload: { a: 1 } }])], [comment("no")]),
    ]);
    const next = {
      name: "n",
      trigger: "manual",
      conditions: fromConditionRows(toConditionRows(conditions)),
      actions: fromActionRows(toActionRows(actions)),
    };
    expect(changedRuleFields({ name: "n", trigger: "manual", conditions, actions }, next)).toEqual({});
  });

  it("dry runs a group", async () => {
    const { ctx, workspace, ticket } = await setup();
    await ticket("a", { priority: "highest" });
    await ticket("b", { priority: "low" });
    const result = await dryRunConditions(ctx, workspace.id, [{ any: [priority("highest"), priority("lowest")] }]);
    expect(result).toMatchObject({ matched: 1, total: 2 });
  });
});

describe("if and for_each", () => {
  it("takes the branch matching the ticket as it is now, and records skipped ones", async () => {
    const { ticket, run, bodies, lastRun } = await setup();
    const story = await ticket("s");
    const steps = await run(story.key, [
      { type: "set_field", field: "priority", value: "highest" },
      when([priority("highest")], [comment("yes")], [comment("no")]),
      when([priority("low")], [comment("never")]),
    ]);
    expect(await bodies(story.id)).toEqual(["yes"]);
    expect(steps.filter((step) => step.type === "if").map((step) => step.info)).toEqual(["then", "skipped"]);
    expect((await lastRun())?.status).toBe("succeeded");
  });

  it("acts on children, the parent and linked tickets", async () => {
    const { ctx, workspace, ticket, child, run, bodies } = await setup();
    const story = await ticket("story");
    const one = await child(story.id, "one");
    const two = await child(story.id, "two");
    const other = await ticket("other");
    await linkTicket(ctx, workspace.id, other.key, story.key, "blocks");

    const steps = await run(story.key, [loop("subtasks", [comment("under {{ticket.title}}")]), loop("linked", [comment("linked")])]);
    expect(await bodies(one.id)).toEqual(["under one"]);
    expect(await bodies(two.id)).toEqual(["under two"]);
    expect(await bodies(other.id)).toEqual(["linked"]);
    expect(await bodies(story.id)).toEqual([]);
    expect(steps.filter((step) => step.info === "each").map((step) => step.count)).toEqual([2, 1]);

    await run(one.key, [loop("parent", [comment("from below")])]);
    expect(await bodies(story.id)).toEqual(["from below"]);
    expect(await run(other.key, [loop("parent", [comment("x")])])).toEqual([{ type: "for_each", ok: true, info: "empty" }]);
  });

  it("links each ticket to the one created for it", async () => {
    const { ticket, child, run } = await setup();
    const story = await ticket("story");
    await child(story.id, "one");
    await child(story.id, "two");
    const target = await ticket("target");
    const steps = await run(story.key, [
      loop("subtasks", [
        { type: "create_ticket", ticketType: "task", title: "follow {{ticket.title}}" },
        { type: "link_ticket", source: "created", relation: "relates to", targetKey: target.key },
      ]),
    ]);
    expect(steps.filter((step) => !step.ok)).toEqual([]);
  });

  it("does not let changes made in a loop trigger rules", async () => {
    const { ctx, workspace, ticket, child, rule, bodies } = await setup();
    const story = await ticket("story");
    const sub = await child(story.id, "one");
    await rule([loop("subtasks", [{ type: "set_status", status: "done" }])], "ticket.status_changed");
    await rule([comment("fired")], "ticket.status_changed", [{ field: "type", op: "eq", value: "subtask" }]);
    await update(ctx, workspace.id, story.key, { status: "done" });
    const [row] = await db.select().from(tickets).where(eq(tickets.id, sub.id));
    expect(row?.statusId).not.toBe(undefined);
    expect((await getByKey(ctx, workspace.id, sub.key)).status).toBe("done");
    expect(await bodies(sub.id)).toEqual([]);
  });

  it("stops at 100 related tickets across loops and says so", async () => {
    const { ticket, child, run, lastRun } = await setup();
    const story = await ticket("story");
    for (let index = 0; index < 51; index += 1) await child(story.id, `c${index}`);
    const touch = [{ type: "call_webhook", event: "e" }];
    const steps = await run(story.key, [loop("subtasks", touch), loop("subtasks", touch)]);
    expect(steps.filter((step) => step.type === "call_webhook")).toHaveLength(100);
    expect(steps.find((step) => step.info === "limit")).toMatchObject({ ok: false, count: 2 });
    expect((await lastRun())?.status).toBe("partial");
  }, 60_000);

  it("runs nothing, visibly, once the rule owner has left the workspace", async () => {
    const { owner, workspace, ticket, child, rule, ctx, lastRun } = await setup();
    const story = await ticket("story");
    await child(story.id, "one");
    const view = await rule([loop("subtasks", [comment("x")]), when([priority("low")], [comment("y")])]);
    const detail = await getByKey(ctx, workspace.id, story.key);
    await db.delete(memberships).where(and(eq(memberships.workspaceId, workspace.id), eq(memberships.userId, owner.id)));
    const row = { ...view, workspaceId: workspace.id } as unknown as Parameters<typeof executeRuleActions>[1];
    const steps = await executeRuleActions(workspace.id, row, detail);
    expect(steps).toMatchObject([{ type: "rule", ok: false, info: "disabled", reason: "actor_left" }]);
    // The departure trigger already disabled the rule, so no extra failed run is logged.
    expect(await lastRun()).toBeUndefined();
  });
});
