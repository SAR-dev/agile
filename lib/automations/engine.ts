import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules, automationRuns } from "@/db/schema/api";
import { issues as I } from "@/db/schema/issues";
import { projects as P, projectFields as PF } from "@/db/schema/projects";
import { statuses as ST } from "@/db/schema/workspaces";
import { create as createComment } from "@/lib/comments/mutations";
import type { IssueDetail, IssueSummary } from "@/lib/issues/types";
import { update as updateIssue } from "@/lib/issues/update";
import { logger } from "@/lib/logger";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { formatIssueKey } from "@/lib/utils";
import { emitWebhookEvent } from "@/lib/webhooks/emit";
import { listStatuses } from "@/lib/workspaces/statuses";
import { type Condition, type EvaluableIssue, matchesConditions } from "./evaluate";
import { ASSIGN_REPORTER, type AutomationAction } from "./service";

/**
 * Automation execution (roadmap Phase 8). Rules run as their creator through
 * the same service validation path as UI writes. Actions never re-trigger
 * rules (AsyncLocalStorage depth guard), so rule chains cannot loop.
 */
const depthStorage = new AsyncLocalStorage<number>();

type RuleRow = typeof automationRules.$inferSelect;

async function evaluableFor(workspaceId: string, detail: IssueDetail): Promise<EvaluableIssue> {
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

async function applyAction(workspaceId: string, rule: RuleRow, detail: IssueDetail, action: AutomationAction): Promise<void> {
  const ownerCtx = await loadCtxForUser(rule.createdBy);
  switch (action.type) {
    case "set_status":
      await updateIssue(ownerCtx, workspaceId, detail.key, { status: String(action.status) });
      return;
    case "assign": {
      const assigneeId = action.assigneeId === ASSIGN_REPORTER ? detail.reporter.id : String(action.assigneeId);
      await updateIssue(ownerCtx, workspaceId, detail.key, { assigneeId });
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
        await updateIssue(ownerCtx, workspaceId, formatIssueKey(child.projectKey, child.number), { status: doneStatus.key });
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
      await updateIssue(ownerCtx, workspaceId, formatIssueKey(parent.projectKey, parent.number), { estimate: total });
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
        await updateIssue(ownerCtx, workspaceId, detail.key, { customFields: { [def.id]: value } });
        return;
      }
      const patch: Record<string, unknown> = { [field]: value };
      await updateIssue(ownerCtx, workspaceId, detail.key, patch as Parameters<typeof updateIssue>[3]);
      return;
    }
    case "add_comment":
      await createComment(ownerCtx, workspaceId, detail.key, { body: String(action.body) });
      return;
    case "call_webhook": {
      const extra =
        action.payload && typeof action.payload === "object" && !Array.isArray(action.payload)
          ? (action.payload as Record<string, unknown>)
          : {};
      await emitWebhookEvent(workspaceId, String(action.event ?? "automation.triggered"), {
        ruleId: rule.id,
        ruleName: rule.name,
        issueKey: detail.key,
        ...extra,
      });
      return;
    }
  }
}

export type AutomationActionOutcome = { type: string; ok: boolean; error?: string };

/** Persists one run-log row (A11b); never throws into the calling flow. */
export async function recordAutomationRun(
  workspaceId: string,
  rule: { id: string; name: string },
  trigger: string,
  issue: { id?: string; key?: string } | null,
  outcomes: AutomationActionOutcome[],
): Promise<void> {
  try {
    const succeeded = outcomes.filter((outcome) => outcome.ok).length;
    const status = outcomes.length === 0 || succeeded === outcomes.length ? "succeeded" : succeeded === 0 ? "failed" : "partial";
    await db.insert(automationRuns).values({
      workspaceId,
      ruleId: rule.id,
      ruleName: rule.name,
      trigger,
      issueId: issue?.id ?? null,
      issueKey: issue?.key ?? null,
      status,
      detail: { actions: outcomes },
    });
  } catch (error) {
    logger.error({ err: error, ruleId: rule.id, workspaceId }, "automation run log write failed");
  }
}

/**
 * Runs one rule's actions as its creator, without re-triggering rules, and
 * records the run (A11b). Never throws; per-action failures are logged and
 * returned as outcomes.
 */
export async function executeRuleActions(
  workspaceId: string,
  rule: RuleRow,
  detail: IssueDetail,
  trigger = "manual",
): Promise<AutomationActionOutcome[]> {
  const outcomes: AutomationActionOutcome[] = [];
  for (const action of rule.actions as AutomationAction[]) {
    try {
      await depthStorage.run(1, () => applyAction(workspaceId, rule, detail, action));
      outcomes.push({ type: action.type, ok: true });
    } catch (error) {
      logger.error({ err: error, ruleId: rule.id, workspaceId }, "automation action failed");
      outcomes.push({ type: action.type, ok: false, error: error instanceof Error ? error.message.slice(0, 200) : "failed" });
    }
  }
  await recordAutomationRun(workspaceId, rule, trigger, detail, outcomes);
  return outcomes;
}

/** Evaluable snapshot from a list summary (dry runs; custom-field conditions read as unset). */
export function evaluableFromSummary(issue: IssueSummary): EvaluableIssue {
  return {
    status: issue.status,
    category: issue.category,
    type: issue.type,
    priority: issue.priority,
    assigneeId: issue.assignee?.id ?? null,
    sprintId: issue.sprintId,
    releaseId: issue.releaseId,
    componentId: issue.componentId,
    dueDate: issue.dueDate,
    labels: issue.labels.map((label) => label.name),
    labelIds: issue.labels.map((label) => label.id),
    custom: {},
  };
}

/**
 * Evaluates enabled rules for one trigger against an issue snapshot. Never
 * throws. Returns true when at least one action succeeded, so callers can
 * skip a refetch of the issue detail when automation changed nothing.
 */
export async function runAutomations(trigger: string, workspaceId: string, detail: IssueDetail): Promise<boolean> {
  if ((depthStorage.getStore() ?? 0) > 0) return false;
  try {
    const rules = await db
      .select()
      .from(automationRules)
      .where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.trigger, trigger), eq(automationRules.enabled, true)));
    if (rules.length === 0) return false;
    const evaluable = await evaluableFor(workspaceId, detail);
    let changed = false;
    for (const rule of rules) {
      if (!matchesConditions(evaluable, rule.conditions as Condition[])) continue;
      const outcomes = await executeRuleActions(workspaceId, rule, detail, trigger);
      if (outcomes.some((outcome) => outcome.ok)) changed = true;
    }
    return changed;
  } catch (error) {
    logger.error({ err: error, workspaceId, trigger }, "automation run failed");
    return false;
  }
}

export { evaluableFor };
