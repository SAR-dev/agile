import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { projects as P, projectFields as PF } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { create as createComment } from "@/lib/comments/mutations";
import { logger } from "@/lib/logger";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { getByKey } from "@/lib/tickets/read-model";
import type { TicketDetail, TicketSummary } from "@/lib/tickets/types";
import { update as updateTicket } from "@/lib/tickets/update";
import { assigneeStatus } from "@/lib/tickets/validate";
import { formatTicketKey } from "@/lib/utils";
import { emitWebhookEvent } from "@/lib/webhooks/emit";
import { listStatuses } from "@/lib/workspaces/statuses";
import { chatMessageAction, createTicketAction, fill, labelAction, linkTicketAction, notifyAction, type RunContext } from "./actions";
import { actorIdOf, checkActor } from "./actor";
import { type EvaluableTicket, matchesConditions } from "./evaluate";
import { type AutomationActionOutcome, countedSteps, recordAutomationRun } from "./record";
import { rulesForTicket } from "./scope";
import { ASSIGN_REPORTER, type AutomationAction } from "./service";
import { relatedKeys } from "./targets";
import { type ConditionEntry, type ForEachTarget, MAX_FOR_EACH_TICKETS } from "./tree";

/**
 * Automation execution (roadmap Phase 8). Rules run as their actor through
 * the same service validation path as UI writes. Actions never re-trigger
 * rules (AsyncLocalStorage depth guard), so rule chains cannot loop.
 */
const depthStorage = new AsyncLocalStorage<number>();

type RuleRow = typeof automationRules.$inferSelect;

async function evaluableFor(workspaceId: string, detail: TicketDetail): Promise<EvaluableTicket> {
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, detail.projectKey)))
    .limit(1);
  const defs = project ? await db.select({ id: PF.id, key: PF.key }).from(PF).where(eq(PF.projectId, project.id)) : [];
  const custom: Record<string, unknown> = {};
  for (const def of defs) {
    if (def.id in detail.customFields) custom[def.key] = detail.customFields[def.id];
  }
  return {
    status: detail.status,
    category: detail.category,
    type: detail.type,
    priority: detail.priority,
    assigneeId: detail.assignee?.id ?? null,
    sprintId: detail.sprintId,
    releaseId: detail.releaseId,
    componentId: detail.componentId,
    dueDate: detail.dueDate,
    labels: detail.labels.map((label) => label.name),
    labelIds: detail.labels.map((label) => label.id),
    custom,
  };
}

async function applyAction(
  workspaceId: string,
  rule: RuleRow,
  detail: TicketDetail,
  action: AutomationAction,
  run: RunContext,
): Promise<void> {
  const ownerCtx = await loadCtxForUser(actorIdOf(rule));
  const scope = { workspaceId, detail, ownerCtx, run };
  switch (action.type) {
    case "create_ticket":
      return createTicketAction(scope, action);
    case "add_label":
    case "remove_label":
      return labelAction(scope, action);
    case "notify":
      return notifyAction(scope, action);
    case "send_chat_message":
      return chatMessageAction(scope, action);
    case "link_ticket":
      return linkTicketAction(scope, action);
    case "set_status":
      await updateTicket(ownerCtx, workspaceId, detail.key, { status: String(action.status) });
      return;
    case "assign": {
      const assigneeId = action.assigneeId === ASSIGN_REPORTER ? detail.reporter.id : String(action.assigneeId);
      // Skip only this step: the current assignee stays and later actions still run.
      if ((await assigneeStatus(db, workspaceId, assigneeId)) === "deactivated") return;
      await updateTicket(ownerCtx, workspaceId, detail.key, { assigneeId });
      return;
    }
    case "complete_children": {
      // Epic-done cascade (B5 recipe): finish every open direct child.
      const doneStatus = (await listStatuses(ownerCtx, workspaceId)).find((status) => status.category === "done");
      if (!doneStatus) return;
      const children = await db
        .select({ projectKey: P.key, number: I.number })
        .from(I)
        .innerJoin(P, eq(P.id, I.projectId))
        .innerJoin(ST, eq(ST.id, I.statusId))
        .where(and(eq(I.parentId, detail.id), isNull(I.deletedAt), ne(ST.category, "done")));
      for (const child of children) {
        await updateTicket(ownerCtx, workspaceId, formatTicketKey(child.projectKey, child.number), { status: doneStatus.key });
      }
      return;
    }
    case "rollup_estimate": {
      // Subtask estimate rollup (B5 recipe): the parent's estimate becomes the
      // sum of its direct children's estimates.
      if (!detail.parentId) return;
      const [parent] = await db
        .select({ projectKey: P.key, number: I.number })
        .from(I)
        .innerJoin(P, eq(P.id, I.projectId))
        .where(eq(I.id, detail.parentId))
        .limit(1);
      if (!parent) return;
      const siblings = await db
        .select({ estimate: I.estimate })
        .from(I)
        .where(and(eq(I.parentId, detail.parentId), isNull(I.deletedAt)));
      // An unestimated subtask must not wipe the parent's own estimate with 0.
      const estimated = siblings.filter((row) => row.estimate !== null && row.estimate !== undefined);
      if (estimated.length === 0) return;
      const total = estimated.reduce((sum, row) => sum + Number(row.estimate), 0);
      await updateTicket(ownerCtx, workspaceId, formatTicketKey(parent.projectKey, parent.number), { estimate: total });
      return;
    }
    case "set_field": {
      const field = String(action.field);
      const value = action.value ?? null;
      if (field.startsWith("custom:")) {
        const [project] = await db
          .select({ id: P.id })
          .from(P)
          .where(and(eq(P.workspaceId, workspaceId), eq(P.key, detail.projectKey)))
          .limit(1);
        if (!project) return;
        const [def] = await db
          .select({ id: PF.id })
          .from(PF)
          .where(and(eq(PF.projectId, project.id), eq(PF.key, field.slice("custom:".length))))
          .limit(1);
        if (!def) return;
        await updateTicket(ownerCtx, workspaceId, detail.key, { customFields: { [def.id]: value } });
        return;
      }
      const patch: Record<string, unknown> = { [field]: value };
      await updateTicket(ownerCtx, workspaceId, detail.key, patch as Parameters<typeof updateTicket>[3]);
      return;
    }
    case "add_comment":
      await createComment(ownerCtx, workspaceId, detail.key, { body: await fill(scope, String(action.body), "comment", 10000) });
      return;
    case "call_webhook": {
      const extra =
        action.payload && typeof action.payload === "object" && !Array.isArray(action.payload)
          ? (action.payload as Record<string, unknown>)
          : {};
      await emitWebhookEvent(workspaceId, String(action.event ?? "automation.triggered"), {
        ruleId: rule.id,
        ruleName: rule.name,
        ticketKey: detail.key,
        ...extra,
      });
      return;
    }
  }
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message.slice(0, 200) : "failed");

type Execution = {
  workspaceId: string;
  rule: RuleRow;
  /** What the trigger knows beyond the ticket: changed fields, the comment, a webhook payload. */
  facts: Record<string, unknown>;
  /** Related tickets `for_each` may still visit in this run. */
  budget: RunBudget;
  outcomes: AutomationActionOutcome[];
};

/** Shared by every ticket of one scheduled run, so the `for_each` limit holds for the run. */
export type RunBudget = { left: number };

/** One ticket's position in a run: the trigger ticket, or a related one inside `for_each`. */
type Frame = { detail: TicketDetail; run: RunContext; ticketKey?: string };

async function runSteps(execution: Execution, frame: Frame, actions: AutomationAction[]): Promise<void> {
  const { workspaceId, rule, outcomes } = execution;
  const where = frame.ticketKey ? { ticketKey: frame.ticketKey } : {};
  for (const action of actions) {
    try {
      if (action.type === "if") await runIf(execution, frame, action);
      else if (action.type === "for_each") await runForEach(execution, frame, action);
      else {
        await depthStorage.run(1, () => applyAction(workspaceId, rule, frame.detail, action, frame.run));
        outcomes.push({ type: action.type, ok: true, ...where });
      }
    } catch (error) {
      logger.error({ err: error, ruleId: rule.id, workspaceId }, "automation action failed");
      outcomes.push({ type: action.type, ok: false, error: errorText(error), ...where });
    }
  }
}

/** Judges the ticket as it is now, so earlier actions of this run count. */
async function runIf(execution: Execution, frame: Frame, action: AutomationAction): Promise<void> {
  const { workspaceId, rule, facts, outcomes } = execution;
  const current = await getByKey(await loadCtxForUser(actorIdOf(rule)), workspaceId, frame.detail.key);
  // Ticket fields win over a webhook payload key of the same name.
  const evaluable: EvaluableTicket = { ...facts, ...(await evaluableFor(workspaceId, current)) };
  const matched = matchesConditions(evaluable, action.conditions as ConditionEntry[]);
  const branch = (matched ? action.then : action.else) as AutomationAction[] | undefined;
  const info = branch?.length ? (matched ? "then" : "else") : "skipped";
  outcomes.push({ type: "if", ok: true, info, ...(frame.ticketKey ? { ticketKey: frame.ticketKey } : {}) });
  if (branch?.length) await runSteps(execution, { ...frame, detail: current }, branch);
}

async function runForEach(execution: Execution, frame: Frame, action: AutomationAction): Promise<void> {
  const { workspaceId, rule, outcomes } = execution;
  const where = frame.ticketKey ? { ticketKey: frame.ticketKey } : {};
  const keys = await relatedKeys(workspaceId, frame.detail.id, action.target as ForEachTarget);
  // Claimed up front, so a nested loop draws on what is left.
  const visit = keys.slice(0, execution.budget.left);
  execution.budget.left -= visit.length;
  if (keys.length === 0) outcomes.push({ type: "for_each", ok: true, info: "empty", ...where });
  else if (visit.length > 0) outcomes.push({ type: "for_each", ok: true, info: "each", count: visit.length, ...where });
  if (visit.length < keys.length) {
    const count = keys.length - visit.length;
    outcomes.push({ type: "for_each", ok: false, info: "limit", count, ...where });
  }
  for (const key of visit) {
    let detail: TicketDetail;
    try {
      detail = await getByKey(await loadCtxForUser(actorIdOf(rule)), workspaceId, key);
    } catch (error) {
      outcomes.push({ type: "for_each", ok: false, error: errorText(error), ticketKey: key });
      continue;
    }
    // A copy of the context: `link_ticket` must mean the ticket created for this one.
    await runSteps(execution, { detail, run: { ...frame.run }, ticketKey: key }, action.actions as AutomationAction[]);
  }
}

/**
 * Runs one rule's actions as its actor, without re-triggering rules, and
 * records the run (A11b). Never throws for a failed action; failures are
 * logged and returned as outcomes. Callers check the rule's project scope.
 */
export async function executeRuleActions(
  workspaceId: string,
  rule: RuleRow,
  detail: TicketDetail,
  trigger = "manual",
  event: { actorId?: string | undefined; facts?: Record<string, unknown>; budget?: RunBudget } = {},
): Promise<AutomationActionOutcome[]> {
  const actor = await checkActor(rule, trigger, detail);
  if (!actor.ok) return actor.outcomes;
  const budget = event.budget ?? { left: MAX_FOR_EACH_TICKETS };
  const execution: Execution = { workspaceId, rule, facts: event.facts ?? {}, budget, outcomes: [] };
  await runSteps(execution, { detail, run: { actorId: event.actorId } }, rule.actions as AutomationAction[]);
  await recordAutomationRun(workspaceId, rule, trigger, detail, execution.outcomes);
  return execution.outcomes;
}

/** Evaluable snapshot from a list summary (dry runs; custom-field conditions read as unset). */
export function evaluableFromSummary(ticket: TicketSummary): EvaluableTicket {
  return {
    status: ticket.status,
    category: ticket.category,
    type: ticket.type,
    priority: ticket.priority,
    assigneeId: ticket.assignee?.id ?? null,
    sprintId: ticket.sprintId,
    releaseId: ticket.releaseId,
    componentId: ticket.componentId,
    dueDate: ticket.dueDate,
    labels: ticket.labels.map((label) => label.name),
    labelIds: ticket.labels.map((label) => label.id),
    custom: {},
  };
}

const enabledRules = (workspaceId: string, trigger: string) =>
  db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.trigger, trigger), eq(automationRules.enabled, true)));

/**
 * Lets a caller skip loading the ticket when nothing would run, including
 * inside a rule's own actions.
 */
export async function hasRules(workspaceId: string, trigger: string): Promise<boolean> {
  if ((depthStorage.getStore() ?? 0) > 0) return false;
  return (await enabledRules(workspaceId, trigger).limit(1)).length > 0;
}

/**
 * Evaluates enabled rules for one trigger against an ticket snapshot. Never
 * throws. Returns true when at least one action succeeded, so callers can
 * skip a refetch of the ticket detail when automation changed nothing.
 */
export async function runAutomations(
  trigger: string,
  workspaceId: string,
  detail: TicketDetail,
  event: Pick<EvaluableTicket, "changedFields" | "commentAuthor" | "commentText" | "prDraft" | "openPullRequests"> & {
    actorId?: string;
  } = {},
): Promise<boolean> {
  if ((depthStorage.getStore() ?? 0) > 0) return false;
  try {
    const rules = await rulesForTicket(workspaceId, detail, await enabledRules(workspaceId, trigger));
    if (rules.length === 0) return false;
    const { actorId, ...facts } = event;
    const evaluable = { ...(await evaluableFor(workspaceId, detail)), ...facts };
    let changed = false;
    for (const rule of rules) {
      if (!matchesConditions(evaluable, rule.conditions as ConditionEntry[])) continue;
      const outcomes = await executeRuleActions(workspaceId, rule, detail, trigger, { actorId, facts });
      if (countedSteps(outcomes).some((outcome) => outcome.ok)) changed = true;
    }
    return changed;
  } catch (error) {
    logger.error({ err: error, workspaceId, trigger }, "automation run failed");
    return false;
  }
}

export type { AutomationActionOutcome };
export { countedSteps, evaluableFor, recordAutomationRun };
