/**
 * Pure condition evaluation for automation rules (roadmap Phase 8). Rules
 * carry JSON conditions `[{ field, op, value }]` (all must match); an entry
 * may instead be `{ any: [...] }`, matching when one of its conditions does.
 * The engine resolves an issue into an `EvaluableIssue` and checks them here.
 * The worker's due-date scan mirrors this logic in plain JS.
 */

import { type ConditionEntry, isGroup } from "./tree";

/** Automation trigger catalogue (client-safe: no server imports). */
export const AUTOMATION_TRIGGERS = [
  "issue.created",
  "issue.status_changed",
  "issue.assigned",
  "issue.field_changed",
  "issue.linked",
  "comment.added",
  "due_date_approaching",
  "schedule",
  "manual",
  "pr.opened",
  "pr.ready",
  "pr.merged",
  "pr.closed",
  "pr.checks_failed",
  "webhook.received",
] as const;
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];

export type ConditionOp = "eq" | "neq" | "contains" | "before" | "after";

export type Condition = { field: string; op: ConditionOp; value: unknown };

/**
 * Condition fields that describe the event, not the issue, with the only
 * trigger that supplies each. Elsewhere they could never match.
 */
export const EVENT_CONDITION_FIELDS: Record<string, AutomationTrigger> = {
  changedField: "issue.field_changed",
  commentAuthor: "comment.added",
  commentText: "comment.added",
};

/** True when a condition on this field can never match under this trigger. */
export function isMisplacedField(field: string, trigger: string): boolean {
  // Generic webhook conditions name payload keys, which may be called anything.
  const only = EVENT_CONDITION_FIELDS[field];
  return !!only && trigger !== only && trigger !== "webhook.received";
}

/**
 * What `issue.field_changed` can watch, besides custom fields (`custom:<key>`).
 * Status has its own trigger, and rank only orders cards.
 */
export const WATCHABLE_FIELDS = [
  "title",
  "description",
  "type",
  "priority",
  "assigneeId",
  "sprintId",
  "releaseId",
  "componentId",
  "parentId",
  "estimate",
  "startDate",
  "dueDate",
  "label",
] as const;

export type EvaluableIssue = {
  status: string;
  category: string;
  type: string;
  priority: string;
  assigneeId: string | null;
  sprintId: string | null;
  releaseId: string | null;
  componentId: string | null;
  dueDate: string | null;
  /** Label names and ids (a `label` condition matches either). */
  labels: string[];
  labelIds: string[];
  /** Custom field values by field key. */
  custom: Record<string, unknown>;
  /** Fields the triggering edit changed (`issue.field_changed`). */
  changedFields?: string[];
  /** The new comment (`comment.added`). */
  commentAuthor?: string;
  commentText?: string;
  /** Extra payload fields (generic webhooks, G9): condition fields fall back to these. */
  [key: string]: unknown;
};

function fieldValue(issue: EvaluableIssue, field: string): unknown {
  if (field.startsWith("custom:")) return issue.custom[field.slice("custom:".length)] ?? null;
  if (field === "label") return issue.labels;
  if (field === "status") return issue.status;
  if (field === "category") return issue.category;
  if (field === "type") return issue.type;
  if (field === "priority") return issue.priority;
  if (field === "assigneeId" || field === "assignee") return issue.assigneeId;
  if (field === "sprintId" || field === "sprint") return issue.sprintId;
  if (field === "releaseId" || field === "release") return issue.releaseId;
  if (field === "componentId" || field === "component") return issue.componentId;
  if (field === "dueDate" || field === "due") return issue.dueDate;
  // Generic webhook payloads (G9): condition fields read payload keys.
  return issue[field];
}

function equals(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || left === undefined || right === null || right === undefined) return false;
  return String(left) === String(right);
}

export function matchesCondition(issue: EvaluableIssue, condition: Condition): boolean {
  const actual = fieldValue(issue, condition.field);
  if (actual === undefined && condition.field !== "changedField") return false;
  if (condition.field === "label") {
    const wanted = String(condition.value ?? "");
    const present = issue.labels.includes(wanted) || issue.labelIds.includes(wanted);
    return condition.op === "neq" ? !present : present;
  }
  if (condition.field === "changedField") {
    const changed = (issue.changedFields ?? []).includes(String(condition.value ?? ""));
    return condition.op === "neq" ? !changed : changed;
  }
  switch (condition.op) {
    case "before":
      return actual != null && String(actual) < String(condition.value ?? "");
    case "after":
      return actual != null && String(actual) > String(condition.value ?? "");
    case "eq":
      return equals(actual, condition.value);
    case "neq":
      return !equals(actual, condition.value);
    case "contains":
      if (Array.isArray(actual)) return actual.some((entry) => equals(entry, condition.value));
      return typeof actual === "string" && typeof condition.value === "string" && actual.includes(condition.value);
  }
}

export function matchesConditions(issue: EvaluableIssue, conditions: ConditionEntry[]): boolean {
  return conditions.every((entry) =>
    isGroup(entry) ? entry.any.some((condition) => matchesCondition(issue, condition)) : matchesCondition(issue, entry),
  );
}
