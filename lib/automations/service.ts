import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { automationRules } from "@/db/schema/api";
import { projects as P, ticketTemplates as T } from "@/db/schema/projects";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import type { ScheduleValue } from "@/lib/schedule";
import { projectByKey } from "@/lib/tickets/lookup";
import { now } from "@/lib/time";
import { validateActionRefs, validateStatusRefs } from "./action-validation";
import { ACTOR_PROBLEMS, actorProblem } from "./actor";
import { isMisplacedField } from "./evaluate";
import { AUTOMATION_ACTION_TYPES, normalizeActions, normalizeConditions } from "./normalize";
import { firstRunOnOrAfter, parseSchedule, SCHEDULE_CONDITION_FIELD, scheduleFromConditions } from "./schedule";
import { managedProjectIds } from "./scope";
import { blockConditions, type ConditionEntry, conditionLeaves, flattenActions, isGroup } from "./tree";

export { AUTOMATION_TRIGGERS, type AutomationTrigger } from "./evaluate";
export { AUTOMATION_ACTION_TYPES, normalizeActions, normalizeConditions };

import { AUTOMATION_TRIGGERS, type AutomationTrigger } from "./evaluate";

/** `assign` sentinel: assign the ticket to its reporter (recipe affordance, B5). */
export const ASSIGN_REPORTER = "reporter";
export type AutomationAction = { type: (typeof AUTOMATION_ACTION_TYPES)[number]; [key: string]: unknown };

export type RuleView = {
  id: string;
  name: string;
  trigger: string;
  conditions: ConditionEntry[];
  actions: AutomationAction[];
  enabled: boolean;
  createdBy: string;
  /** Null runs as the creator. */
  actorId: string | null;
  /** Null runs in the whole workspace. */
  projectId: string | null;
  disabledReason: string | null;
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
    conditions: row.conditions as ConditionEntry[],
    actions: row.actions as AutomationAction[],
    enabled: row.enabled,
    createdBy: row.createdBy,
    actorId: row.actorId,
    projectId: row.projectId,
    disabledReason: row.disabledReason,
    createdAt: row.createdAt.toISOString(),
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    nextRunAt: row.nextRunAt?.toISOString() ?? null,
  };
}

function validateEventFields(trigger: AutomationTrigger, conditions: ConditionEntry[], actions: AutomationAction[]) {
  const misplaced = conditionLeaves([...conditions, ...blockConditions(actions)]).find((condition) =>
    isMisplacedField(condition.field, trigger),
  );
  if (misplaced) {
    throw new ValidationError(`A ${misplaced.field} condition does not work with the ${trigger} trigger`, { conditions: "invalid" });
  }
}

/**
 * Cross-field schedule rules (B4): a `schedule` trigger must carry a valid
 * schedule condition. It either only creates tickets from templates of this
 * workspace (or of the rule's project), or it has conditions selecting the
 * existing tickets to act on. Other triggers may not create from templates.
 */
async function validateScheduleShape(
  workspaceId: string,
  trigger: AutomationTrigger,
  conditions: ConditionEntry[],
  actions: AutomationAction[],
  projectId: string | null,
) {
  const creates = flattenActions(actions).filter((action) => action.type === "create_from_template");
  if (trigger !== "schedule") {
    if (creates.length > 0) {
      throw new ValidationError("create_from_template actions only run on schedule rules", { actions: "invalid" });
    }
    return;
  }
  if (!scheduleFromConditions(conditions)) {
    throw new ValidationError("A schedule rule needs a schedule condition", { conditions: "invalid" });
  }
  if (creates.length === 0) {
    const selection = conditions.filter((entry) => isGroup(entry) || entry.field !== SCHEDULE_CONDITION_FIELD);
    if (selection.length === 0) {
      throw new ValidationError("A schedule rule needs a condition that selects tickets", { conditions: "invalid" });
    }
    if (conditionLeaves(selection).some((condition) => condition.field === "dueWithinDays")) {
      throw new ValidationError("dueWithinDays only works with the due date trigger", { conditions: "invalid" });
    }
    return;
  }
  // Top level only: the scheduler does not look inside blocks for templates.
  if (actions.some((action) => action.type !== "create_from_template")) {
    throw new ValidationError("A schedule rule needs only create_from_template actions", { actions: "invalid" });
  }
  const templateIds = creates.map((action) => String(action.templateId));
  const found = await db
    .select({ id: T.id })
    .from(T)
    .where(and(eq(T.workspaceId, workspaceId), inArray(T.id, templateIds), projectId ? eq(T.projectId, projectId) : undefined));
  if (found.length !== new Set(templateIds).size) {
    throw new ValidationError("A schedule rule names a template outside this workspace or project", { actions: "invalid" });
  }
}

async function assertProject(workspaceId: string, projectId: string | null) {
  if (!projectId) return;
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.id, projectId), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new ValidationError("Unknown project", { projectId: "invalid" });
}

async function assertActorCanRun(workspaceId: string, userId: string, projectId: string | null) {
  const problem = await actorProblem(workspaceId, userId, projectId);
  if (problem) throw new ValidationError(ACTOR_PROBLEMS[problem], { actorId: "invalid" });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A chosen actor lends the rule their permissions, so every change of who that is gets audited. */
async function auditActorChange(tx: Tx, ctx: Ctx, rule: RuleRow, from: string) {
  const to = rule.actorId ?? rule.createdBy;
  if (from === to) return;
  await tx.insert(adminAudit).values({
    actorId: ctx.userId,
    action: "automation:actor-change",
    targetType: "automation_rule",
    targetId: rule.id,
    detail: { workspaceId: rule.workspaceId, ruleName: rule.name, from, to },
  });
}

function firstScheduleRun(conditions: ConditionEntry[]): Date | null {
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

/** Asserts the caller may manage rules for `projectId` (null = workspace-wide, owners only). */
export function assertAutomationManager(ctx: Ctx, workspaceId: string, projectId: string | null) {
  assertCan(ctx, "automation:manage", { workspaceId, ...(projectId ? { projectId } : {}) });
}

/** Rules visible to the caller: workspace owners see all, project leads only their projects. */
export async function listRules(ctx: Ctx, workspaceId: string, projectId?: string | null): Promise<RuleView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const allowed = projectId
    ? (assertAutomationManager(ctx, workspaceId, projectId), [projectId])
    : await managedProjectIds(ctx, workspaceId);
  if (allowed !== null && allowed.length === 0) return [];
  const rows = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.workspaceId, workspaceId), allowed === null ? undefined : inArray(automationRules.projectId, allowed)))
    .orderBy(asc(automationRules.createdAt));
  return rows.map(toView);
}

export async function createRule(
  ctx: Ctx,
  workspaceId: string,
  input: {
    name: string;
    trigger: string;
    conditions?: unknown;
    actions: unknown;
    enabled?: boolean;
    projectId?: string | null | undefined;
    actorId?: string | null | undefined;
  },
): Promise<RuleView> {
  const projectId = input.projectId ?? null;
  assertAutomationManager(ctx, workspaceId, projectId);
  const trigger = normalizeTrigger(input.trigger);
  const conditions = normalizeConditions(input.conditions ?? []);
  const actions = normalizeActions(input.actions);
  validateEventFields(trigger, conditions, actions);
  const actorId = input.actorId && input.actorId !== ctx.userId ? input.actorId : null;
  await assertProject(workspaceId, projectId);
  await validateScheduleShape(workspaceId, trigger, conditions, actions, projectId);
  await validateActionRefs(workspaceId, actions, can(ctx, "workspace:manage", { workspaceId }));
  await validateStatusRefs(workspaceId, trigger, conditions, actions);
  await assertActorCanRun(workspaceId, actorId ?? ctx.userId, projectId);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(automationRules)
      .values({
        workspaceId,
        projectId,
        actorId,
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
    await auditActorChange(tx, ctx, row, ctx.userId);
    return toView(row);
  });
}

export async function updateRule(
  ctx: Ctx,
  workspaceId: string,
  ruleId: string,
  input: {
    name?: string;
    trigger?: string;
    conditions?: unknown;
    actions?: unknown;
    enabled?: boolean;
    projectId?: string | null | undefined;
    actorId?: string | null | undefined;
  },
): Promise<RuleView> {
  const row = await scopedRule(workspaceId, ruleId);
  assertAutomationManager(ctx, workspaceId, row.projectId);
  const nextTrigger = input.trigger !== undefined ? normalizeTrigger(input.trigger) : (row.trigger as AutomationTrigger);
  const nextConditions = input.conditions !== undefined ? normalizeConditions(input.conditions) : (row.conditions as ConditionEntry[]);
  const nextActions = input.actions !== undefined ? normalizeActions(input.actions) : (row.actions as AutomationAction[]);
  validateEventFields(nextTrigger, nextConditions, nextActions);
  const projectId = input.projectId !== undefined ? input.projectId : row.projectId;
  const chosen = input.actorId !== undefined ? input.actorId : row.actorId;
  const actorId = chosen === row.createdBy ? null : chosen;
  const scopeChanged = projectId !== row.projectId;
  const actorChanged = actorId !== row.actorId;
  if (scopeChanged) {
    assertAutomationManager(ctx, workspaceId, projectId);
    await assertProject(workspaceId, projectId);
  }
  await validateScheduleShape(workspaceId, nextTrigger, nextConditions, nextActions, projectId);
  // Only when actions are sent: a rule whose chat channel was deleted can still be paused or renamed.
  if (input.actions !== undefined) await validateActionRefs(workspaceId, nextActions, can(ctx, "workspace:manage", { workspaceId }));
  // Same reason: only the parts being saved, so an already broken rule can still be paused.
  await validateStatusRefs(
    workspaceId,
    nextTrigger,
    input.conditions !== undefined ? nextConditions : [],
    input.actions !== undefined ? nextActions : [],
  );
  // Editing the schedule, switching to/from it, or resuming a paused rule
  // recomputes the next run from now (a resumed rule must not back-fill the
  // days it was paused); a plain name edit leaves the claimed cadence alone.
  const resuming = input.enabled === true && !row.enabled;
  if (resuming || scopeChanged || actorChanged) await assertActorCanRun(workspaceId, actorId ?? row.createdBy, projectId);
  const scheduleTouched = input.trigger !== undefined || input.conditions !== undefined || resuming;
  const nextRunPatch =
    nextTrigger === "schedule"
      ? scheduleTouched
        ? { nextRunAt: firstScheduleRun(nextConditions) }
        : {}
      : row.trigger === "schedule"
        ? { nextRunAt: null }
        : {};
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(automationRules)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.trigger !== undefined ? { trigger: nextTrigger } : {}),
        ...(input.conditions !== undefined ? { conditions: nextConditions } : {}),
        ...(input.actions !== undefined ? { actions: nextActions } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(scopeChanged ? { projectId } : {}),
        ...(actorChanged ? { actorId } : {}),
        // The stored reason is about the old setup, or a person has now decided.
        ...(input.enabled !== undefined || scopeChanged || actorChanged ? { disabledReason: null } : {}),
        ...nextRunPatch,
        updatedAt: now(),
      })
      .where(eq(automationRules.id, row.id))
      .returning();
    if (!updated) throw new NotFoundError("Rule not found");
    await auditActorChange(tx, ctx, updated, row.actorId ?? row.createdBy);
    return toView(updated);
  });
}

export async function deleteRule(ctx: Ctx, workspaceId: string, ruleId: string): Promise<{ id: string }> {
  const row = await scopedRule(workspaceId, ruleId);
  assertAutomationManager(ctx, workspaceId, row.projectId);
  await db.delete(automationRules).where(eq(automationRules.id, row.id));
  return { id: row.id };
}

/**
 * Creates the recurring-ticket rule for one template (B4): a `schedule`
 * trigger rule, owned by the caller (tickets are created as them, like every
 * automation action). Workspace owners only, like all rule management.
 */
export async function createRecurringRule(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  templateId: string,
  schedule: unknown,
): Promise<RecurringRuleView> {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  assertAutomationManager(ctx, workspaceId, project.id);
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
    projectId: project.id,
  });
  return { ...rule, templateId, templateName: template.name, projectKey };
}

/** Recurring rules whose template lives in this project (for the templates settings section). */
export async function listRecurringRules(ctx: Ctx, workspaceId: string, projectKey: string): Promise<RecurringRuleView[]> {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  assertAutomationManager(ctx, workspaceId, project.id);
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
