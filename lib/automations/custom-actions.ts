import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { automationRules } from "@/db/schema/api";
import { ValidationError } from "@/lib/errors";
import { issueByKey } from "@/lib/issues/lookup";
import { getByKey } from "@/lib/issues/read-model";
import type { IssueDetail } from "@/lib/issues/types";
import type { Ctx } from "@/lib/permissions/can";
import { countedSteps, evaluableFor, executeRuleActions } from "./engine";
import { matchesConditions } from "./evaluate";
import { rulesForIssue } from "./scope";
import type { ConditionEntry } from "./tree";

/**
 * Custom actions (D3): `manual`-trigger rules the user runs from the issue
 * page. The caller needs issue:edit on the issue; the actions themselves run
 * as the rule's actor through the normal engine (depth-guarded, so they
 * cannot chain into other rules). Conditions filter which actions are
 * offered for a given issue.
 */
export type CustomActionView = { id: string; name: string };

async function availableRules(workspaceId: string, detail: IssueDetail) {
  const all = await db
    .select()
    .from(automationRules)
    .where(and(eq(automationRules.workspaceId, workspaceId), eq(automationRules.trigger, "manual"), eq(automationRules.enabled, true)));
  const rules = await rulesForIssue(workspaceId, detail, all);
  if (rules.length === 0) return [];
  const evaluable = await evaluableFor(workspaceId, detail);
  return rules.filter((rule) => matchesConditions(evaluable, rule.conditions as ConditionEntry[]));
}

/** Manual actions whose conditions match this issue (any project viewer may list them). */
export async function listCustomActions(ctx: Ctx, workspaceId: string, key: string): Promise<CustomActionView[]> {
  const detail = await getByKey(ctx, workspaceId, key);
  const rules = await availableRules(workspaceId, detail);
  return rules.map((rule) => ({ id: rule.id, name: rule.name }));
}

/** Runs one manual action set against the issue as its actor; returns the fresh detail. */
export async function runCustomAction(ctx: Ctx, workspaceId: string, key: string, ruleId: string): Promise<IssueDetail> {
  // The caller must be able to edit this issue; actions then run as the rule's actor.
  await issueByKey(ctx, workspaceId, key, "issue:edit");
  const detail = await getByKey(ctx, workspaceId, key);
  const rules = await availableRules(workspaceId, detail);
  const rule = rules.find((candidate) => candidate.id === ruleId);
  if (!rule) throw new ValidationError("This action is not available for this issue", { ruleId: "invalid" });
  const outcomes = await executeRuleActions(workspaceId, rule, detail, "manual", { actorId: ctx.userId });
  // The engine never throws; without this the person would see a success
  // toast for a blocked step (transition rules, validation, a missing field).
  const steps = countedSteps(outcomes);
  const failed = steps.filter((outcome) => !outcome.ok);
  if (failed.length > 0) {
    const reason = failed[0]?.error ?? "the action could not be applied";
    const prefix = failed.length === steps.length ? "" : `${steps.length - failed.length} of ${steps.length} steps applied; `;
    throw new ValidationError(`${prefix}${reason}`, { ruleId: "action_failed" });
  }
  return getByKey(ctx, workspaceId, key);
}
