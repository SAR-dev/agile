import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  changedRuleFields,
  fromActionRows,
  fromConditionRows,
  isIncompleteAction,
  isIncompleteCondition,
  type StoredAction,
  type StoredConditionEntry,
  splitSetField,
  toActionRows,
  toConditionRows,
} from "@/lib/automations/form";
import { listRuleFormOptions } from "@/lib/automations/options";
import { AUTOMATION_RECIPES, matchStatusKey } from "@/lib/automations/recipes";
import { createRule, type RuleView, updateRule } from "@/lib/automations/service";
import { ForbiddenError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createStatus } from "@/lib/workspaces/statuses";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

/** What the edit form saves when nothing is touched. */
const reopen = (rule: { name: string; trigger: string; conditions: StoredConditionEntry[]; actions: StoredAction[] }) => ({
  name: rule.name,
  trigger: rule.trigger,
  conditions: fromConditionRows(toConditionRows(rule.conditions)),
  actions: fromActionRows(toActionRows(rule.actions)),
});

/** Shapes the builder has no editor for, or would flatten to a string. */
const AWKWARD = {
  conditions: [
    { field: "assigneeId", op: "eq", value: null },
    { field: "custom:points", op: "eq", value: 3 },
    { field: "payload.severity", op: "contains", value: "sev1" },
  ],
  actions: [
    { type: "call_webhook", event: "deploy", payload: { env: "prod", retries: 2 } },
    { type: "set_field", field: "sprintId", value: null },
    { type: "set_field", field: "custom:points", value: 5 },
    { type: "complete_children" },
  ],
};

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return { owner, member, workspace, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member") };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("rule form round trip", () => {
  it("saves every recipe and awkward stored shape back unchanged", async () => {
    const { workspace, ownerCtx } = await setup();
    const review = await createStatus(ownerCtx, workspace.id, { name: "In review", category: "doing" });
    const keys = ["todo", "in_progress", "done", review.key];
    const inputs = [
      ...AUTOMATION_RECIPES.map((recipe) => ({
        ...recipe,
        name: recipe.id,
        actions: recipe.actions.map((action) =>
          action.type === "set_status" ? { ...action, status: matchStatusKey(String(action.status), keys) } : action,
        ),
      })),
      { name: "awkward", trigger: "webhook.received", ...AWKWARD },
    ];
    for (const input of inputs) {
      const created = await createRule(ownerCtx, workspace.id, input);
      const draft = reopen(created);
      expect(changedRuleFields(created, draft)).toEqual({});
      const saved: RuleView = await updateRule(ownerCtx, workspace.id, created.id, draft);
      expect(saved.conditions).toEqual(created.conditions);
      expect(saved.actions).toEqual(created.actions);
    }
  });

  it("keeps schedule conditions and template actions, shown read-only", () => {
    const conditions = [{ field: "schedule", op: "eq", value: { cadence: "weekly", weekdays: [1], monthDay: 1, startDate: "2026-01-01" } }];
    const actions = [{ type: "create_from_template", templateId: "0f8fad5b-d9cb-469f-a165-70867728950e" }];
    const conditionRows = toConditionRows(conditions);
    const actionRows = toActionRows(actions);
    expect(conditionRows[0]?.locked).toBe(true);
    expect(actionRows[0]?.locked).toBe(true);
    expect(fromConditionRows(conditionRows)).toEqual(conditions);
    expect(fromActionRows(actionRows)).toEqual(actions);
  });

  it("reports only what changed and keeps hidden action keys", () => {
    const original = { name: "Hook", trigger: "manual", ...AWKWARD };
    const rows = toActionRows(original.actions);
    const edited = rows.map((row) => (row.action === "call_webhook" ? { ...row, value: "release" } : row));
    const next = { ...reopen(original), actions: fromActionRows(edited, { points: "number" }) };
    expect(Object.keys(changedRuleFields(original, next))).toEqual(["actions"]);
    expect(next.actions[0]).toEqual({ type: "call_webhook", event: "release", payload: { env: "prod", retries: 2 } });
  });

  it("handles custom field values by kind", () => {
    expect(splitSetField("custom:env:a:b")).toEqual({ field: "custom:env", value: "a:b" });
    const row = (value: string) => ({ id: value, action: "set_field", value });
    expect(fromActionRows([row("custom:points:8"), row("custom:done:true")], { points: "number", done: "checkbox" })).toEqual([
      { type: "set_field", field: "custom:points", value: 8 },
      { type: "set_field", field: "custom:done", value: true },
    ]);
  });

  it("flags unfinished rows instead of silently dropping a condition", () => {
    const [stored] = toConditionRows([{ field: "assigneeId", op: "eq", value: null }]);
    if (!stored) throw new Error("no row");
    expect(isIncompleteCondition(stored)).toBe(false);
    expect(isIncompleteCondition({ ...stored, field: "priority" })).toBe(true);
    expect(isIncompleteAction({ id: "a", action: "set_field", value: "priority:" })).toBe(true);
    expect(isIncompleteAction({ id: "b", action: "complete_children", value: "" })).toBe(false);
  });
});

describe("rule form round trip for multi-setting actions", () => {
  const stored = [
    { type: "create_ticket", ticketType: "subtask", title: "Design", asSubtask: true },
    { type: "add_label", label: "urgent" },
    { type: "notify", to: "assignee", message: "Ready" },
    { type: "link_ticket", targetKey: "ENG-1" },
  ];

  it("saves untouched actions back as they were", () => {
    expect(fromActionRows(toActionRows(stored))).toEqual(stored);
  });

  it("does not restore a cleared setting from the stored action", () => {
    const [row] = toActionRows(stored);
    if (!row) throw new Error("no row");
    const edited = { ...row, value: JSON.stringify({ ticketType: "task", title: "Design" }) };
    expect(fromActionRows([edited])).toEqual([{ type: "create_ticket", ticketType: "task", title: "Design" }]);
  });

  it("flags missing settings", () => {
    const incomplete = (action: string, value: string) => isIncompleteAction({ id: action, action, value });
    expect(incomplete("create_ticket", "")).toBe(true);
    expect(incomplete("notify", JSON.stringify({ to: "assignee" }))).toBe(true);
    expect(incomplete("link_ticket", JSON.stringify({ targetKey: "nope" }))).toBe(true);
    expect(incomplete("link_ticket", JSON.stringify({ targetKey: "ENG-2" }))).toBe(false);
    expect(incomplete("set_field", "estimate:lots")).toBe(true);
  });
});

describe("rule form options", () => {
  it("offers form options to owners and refuses rule writes from plain members", async () => {
    const { workspace, ownerCtx, memberCtx, owner, member } = await setup();
    const options = await listRuleFormOptions(ownerCtx, workspace.id);
    expect(options.members.map((entry) => entry.value).sort()).toEqual([owner.id, member.id].sort());
    await expect(
      createRule(memberCtx, workspace.id, {
        name: "Member rule",
        trigger: "ticket.created",
        actions: [{ type: "set_field", field: "priority", value: "high" }],
      }),
    ).rejects.toThrow(ForbiddenError);
  });
});
