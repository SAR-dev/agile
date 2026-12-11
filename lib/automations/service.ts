import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import type { Condition } from "./evaluate";

export { AUTOMATION_TRIGGERS, type AutomationTrigger } from "./evaluate";

import { AUTOMATION_TRIGGERS, type AutomationTrigger } from "./evaluate";

export const AUTOMATION_ACTION_TYPES = [
  "set_status",
  "set_field",
  "assign",
  "add_comment",
  "call_webhook",
  "complete_children",
  "rollup_estimate",
] as const;
/** `assign` sentinel: assign the issue to its reporter (recipe affordance, B5). */
export const ASSIGN_REPORTER = "reporter";
export type AutomationAction = { type: (typeof AUTOMATION_ACTION_TYPES)[number]; [key: string]: unknown };

export type RuleView = {
  id: string;
  name: string;
  trigger: string;
  conditions: Condition[];
  actions: AutomationAction[];
  enabled: boolean;
  createdBy: string;
  createdAt: string;
};

type RuleRow = typeof automationRules.$inferSelect;

function toView(row: RuleRow): RuleView {
  return {
    id: row.id,
    name: row.name,
    trigger: row.trigger,
    conditions: row.conditions as Condition[],
    actions: row.actions as AutomationAction[],
    enabled: row.enabled,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

const OPS = ["eq", "neq", "contains"] as const;

export function normalizeConditions(raw: unknown): Condition[] {
  if (!Array.isArray(raw)) throw new ValidationError("Conditions must be an array", { conditions: "invalid" });
  return raw.map((entry, index) => {
    const condition = entry as Record<string, unknown>;
    const field = typeof condition.field === "string" ? condition.field.trim() : "";
    const op = condition.op;
    if (!field) throw new ValidationError(`Condition ${index + 1} needs a field`, { conditions: "invalid" });
    if (!(OPS as readonly unknown[]).includes(op)) {
      throw new ValidationError(`Condition ${index + 1} has an unknown operator`, { conditions: "invalid" });
    }
    return { field, op: op as Condition["op"], value: condition.value ?? null };
  });
}

export function normalizeActions(raw: unknown): AutomationAction[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("A rule needs at least one action", { actions: "required" });
  return raw.map((entry, index) => {
    const action = entry as Record<string, unknown>;
    const type = action.type;
    if (!(AUTOMATION_ACTION_TYPES as readonly unknown[]).includes(type)) {
      throw new ValidationError(`Action ${index + 1} has an unknown type`, { actions: "invalid" });
    }
    const kind = type as AutomationAction["type"];
    const need = (key: string) => {
      if (action[key] === undefined || action[key] === "") {
        throw new ValidationError(`Action ${index + 1} (${kind}) needs ${key}`, { actions: "invalid" });
      }
    };
    if (kind === "set_status") need("status");
    if (kind === "set_field") {
      need("field");
      if (!("value" in action)) need("value");
      const field = String(action.field);
      const allowed = ["priority", "sprintId", "releaseId", "componentId", "dueDate", "assigneeId"];
      if (!allowed.includes(field) && !field.startsWith("custom:")) {
        throw new ValidationError(`Action ${index + 1} (set_field) cannot set ${field}`, { actions: "invalid" });
      }
    }
    if (kind === "assign") need("assigneeId");
    if (kind === "add_comment") need("body");
    return action as AutomationAction;
  });
}

function normalizeTrigger(trigger: string): AutomationTrigger {
  if (!(AUTOMATION_TRIGGERS as readonly string[]).includes(trigger)) {
    throw new ValidationError(`Unknown trigger: ${trigger}`, { trigger: "invalid" });
  }
  return trigger as AutomationTrigger;
}

async function scopedRule(workspaceId: string, ruleId: string): Promise<RuleRow> {
  const [row] = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.id, ruleId), eq(automationRules.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Rule not found");
  return row;
}

export async function listRules(ctx: Ctx, workspaceId: string): Promise<RuleView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const rows = await db
    .select()
    .from(automationRules)
    .where(eq(automationRules.workspaceId, workspaceId))
    .orderBy(asc(automationRules.createdAt));
  return rows.map(toView);
}

export async function createRule(
  ctx: Ctx,
  workspaceId: string,
  input: { name: string; trigger: string; conditions?: unknown; actions: unknown; enabled?: boolean },
): Promise<RuleView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [row] = await db
    .insert(automationRules)
    .values({
      workspaceId,
      name: input.name,
      trigger: normalizeTrigger(input.trigger),
      conditions: normalizeConditions(input.conditions ?? []),
      actions: normalizeActions(input.actions),
      enabled: input.enabled ?? true,
      createdBy: ctx.userId,
    })
    .returning();
  if (!row) throw new ValidationError("Rule could not be created");
  return toView(row);
}

export async function updateRule(
  ctx: Ctx,
  workspaceId: string,
  ruleId: string,
  input: { name?: string; trigger?: string; conditions?: unknown; actions?: unknown; enabled?: boolean },
): Promise<RuleView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedRule(workspaceId, ruleId);
  const [updated] = await db
    .update(automationRules)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.trigger !== undefined ? { trigger: normalizeTrigger(input.trigger) } : {}),
      ...(input.conditions !== undefined ? { conditions: normalizeConditions(input.conditions) } : {}),
      ...(input.actions !== undefined ? { actions: normalizeActions(input.actions) } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      updatedAt: now(),
    })
    .where(eq(automationRules.id, row.id))
    .returning();
  if (!updated) throw new NotFoundError("Rule not found");
  return toView(updated);
}

export async function deleteRule(ctx: Ctx, workspaceId: string, ruleId: string): Promise<{ id: string }> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedRule(workspaceId, ruleId);
  await db.delete(automationRules).where(eq(automationRules.id, row.id));
  return { id: row.id };
}
