import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { issueTemplates as T } from "@/db/schema/projects";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { projectByKey } from "@/lib/issues/lookup";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import type { ScheduleValue } from "@/lib/schedule";
import { now } from "@/lib/time";
import type { Condition } from "./evaluate";
import { firstRunOnOrAfter, parseSchedule, SCHEDULE_CONDITION_FIELD, scheduleFromConditions } from "./schedule";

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
  "create_from_template",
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
  lastRunAt: string | null;
  nextRunAt: string | null;
};

/** A schedule rule bound to one project template (B4), for the templates settings section. */
export type RecurringRuleView = RuleView & { templateId: string; templateName: string; projectKey: string };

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
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    nextRunAt: row.nextRunAt?.toISOString() ?? null,
  };
}

const OPS = ["eq", "neq", "contains", "before", "after"] as const;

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
    if (kind === "create_from_template") {
      need("templateId");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(action.templateId))) {
        throw new ValidationError(`Action ${index + 1} (create_from_template) needs a template id`, { actions: "invalid" });
      }
    }
    return action as AutomationAction;
  });
}

/**
 * Cross-field schedule rules (B4): a `schedule` trigger must carry a valid
 * schedule condition and only `create_from_template` actions naming templates
 * in this workspace; other triggers may not use that action.
 */
async function validateScheduleShape(
  workspaceId: string,
  trigger: AutomationTrigger,
  conditions: Condition[],
  actions: AutomationAction[],
) {
  const creates = actions.filter((action) => action.type === "create_from_template");
  if (trigger !== "schedule") {
    if (creates.length > 0) {
      throw new ValidationError("create_from_template actions only run on schedule rules", { actions: "invalid" });
    }
    return;
  }
  if (!scheduleFromConditions(conditions)) {
    throw new ValidationError("A schedule rule needs a schedule condition", { conditions: "invalid" });
  }
  if (creates.length === 0 || creates.length !== actions.length) {
    throw new ValidationError("A schedule rule needs only create_from_template actions", { actions: "invalid" });
  }
  const templateIds = creates.map((action) => String(action.templateId));
  const found = await db
    .select({ id: T.id })
    .from(T)
    .where(and(eq(T.workspaceId, workspaceId), inArray(T.id, templateIds)));
  if (found.length !== new Set(templateIds).size) {
    throw new ValidationError("A schedule rule names a template outside this workspace", { actions: "invalid" });
  }
}

function firstScheduleRun(conditions: Condition[]): Date | null {
  const schedule = scheduleFromConditions(conditions);
  return schedule ? firstRunOnOrAfter(schedule, now()) : null;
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
  const trigger = normalizeTrigger(input.trigger);
  const conditions = normalizeConditions(input.conditions ?? []);
  const actions = normalizeActions(input.actions);
  await validateScheduleShape(workspaceId, trigger, conditions, actions);
  const [row] = await db
    .insert(automationRules)
    .values({
      workspaceId,
      name: input.name,
      trigger,
      conditions,
      actions,
      enabled: input.enabled ?? true,
      nextRunAt: trigger === "schedule" ? firstScheduleRun(conditions) : null,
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
  const nextTrigger = input.trigger !== undefined ? normalizeTrigger(input.trigger) : (row.trigger as AutomationTrigger);
  const nextConditions = input.conditions !== undefined ? normalizeConditions(input.conditions) : (row.conditions as Condition[]);
  const nextActions = input.actions !== undefined ? normalizeActions(input.actions) : (row.actions as AutomationAction[]);
  await validateScheduleShape(workspaceId, nextTrigger, nextConditions, nextActions);
  // Editing the schedule, switching to/from it, or resuming a paused rule
  // recomputes the next run from now (a resumed rule must not back-fill the
  // days it was paused); a plain name edit leaves the claimed cadence alone.
  const resuming = input.enabled === true && !row.enabled;
  const scheduleTouched = input.trigger !== undefined || input.conditions !== undefined || resuming;
  const nextRunPatch =
    nextTrigger === "schedule"
      ? scheduleTouched
        ? { nextRunAt: firstScheduleRun(nextConditions) }
        : {}
      : row.trigger === "schedule"
        ? { nextRunAt: null }
        : {};
  const [updated] = await db
    .update(automationRules)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.trigger !== undefined ? { trigger: nextTrigger } : {}),
      ...(input.conditions !== undefined ? { conditions: nextConditions } : {}),
      ...(input.actions !== undefined ? { actions: nextActions } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...nextRunPatch,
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

/**
 * Creates the recurring-issue rule for one template (B4): a `schedule`
 * trigger rule, owned by the caller (issues are created as them, like every
 * automation action). Workspace owners only, like all rule management.
 */
export async function createRecurringRule(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  templateId: string,
  schedule: unknown,
): Promise<RecurringRuleView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const project = await projectByKey(ctx, workspaceId, projectKey, "issue:view");
  const [template] = await db
    .select({ id: T.id, name: T.name })
    .from(T)
    .where(and(eq(T.id, templateId), eq(T.projectId, project.id), eq(T.workspaceId, workspaceId)))
    .limit(1);
  if (!template) throw new ValidationError("Unknown template", { templateId: "invalid" });
  const parsed: ScheduleValue = parseSchedule(schedule);
  const rule = await createRule(ctx, workspaceId, {
    name: `Recurring: ${template.name}`,
    trigger: "schedule",
    conditions: [{ field: SCHEDULE_CONDITION_FIELD, op: "eq", value: parsed }],
    actions: [{ type: "create_from_template", templateId }],
    enabled: true,
  });
  return { ...rule, templateId, templateName: template.name, projectKey };
}

/** Recurring rules whose template lives in this project (for the templates settings section). */
export async function listRecurringRules(ctx: Ctx, workspaceId: string, projectKey: string): Promise<RecurringRuleView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const project = await projectByKey(ctx, workspaceId, projectKey, "issue:view");
  const templates = await db.select({ id: T.id, name: T.name }).from(T).where(eq(T.projectId, project.id));
  const byId = new Map(templates.map((row) => [row.id, row.name]));
  const rows = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.trigger, "schedule")))
    .orderBy(asc(automationRules.createdAt));
  return rows.flatMap((row) => {
    const action = (row.actions as AutomationAction[]).find((entry) => entry.type === "create_from_template");
    const templateId = typeof action?.templateId === "string" ? action.templateId : null;
    if (!templateId || !byId.has(templateId)) return [];
    return [{ ...toView(row), templateId, templateName: byId.get(templateId) ?? "", projectKey }];
  });
}
