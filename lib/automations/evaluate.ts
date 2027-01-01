/**
 * Pure condition evaluation for automation rules (roadmap Phase 8). Rules
 * carry JSON conditions `[{ field, op, value }]` (all must match); an entry
 * may instead be `{ any: [...] }`, matching when one of its conditions does.
 * The engine resolves an ticket into an `EvaluableTicket` and checks them here.
 * The worker's due-date scan mirrors this logic in plain JS.
 */

import { type ConditionEntry, isGroup } from "./tree";

/** Automation trigger catalogue (client-safe: no server imports). */
export const AUTOMATION_TRIGGERS = [
  "ticket.created",
  "ticket.status_changed",
  "ticket.assigned",
  "ticket.field_changed",
  "ticket.linked",
  "comment.added",
  "due_date_approaching",
  "schedule",
  "manual",
  "pr.opened",
  "pr.ready",
  "pr.merged",
  "pr.closed",
  "pr.checks_failed",
  "pr.review_requested",
  "pr.changes_requested",
  "pr.approved",
  "webhook.received",
] as const;
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];

export type ConditionOp = "eq" | "neq" | "contains" | "before" | "after";

export type Condition = { field: string; op: ConditionOp; value: unknown };

const PR_TRIGGERS = AUTOMATION_TRIGGERS.filter((trigger) => trigger.startsWith("pr."));

/**
 * Condition fields that describe the event, not the ticket, with the only
 * triggers that supply each. Elsewhere they could never match.
 */
export const EVENT_CONDITION_FIELDS: Record<string, readonly AutomationTrigger[]> = {
  changedField: ["ticket.field_changed"],
  commentAuthor: ["comment.added"],
  commentText: ["comment.added"],
  prDraft: ["pr.opened"],
  openPullRequests: PR_TRIGGERS,
};

/** True when a condition on this field can never match under this trigger. */
export function isMisplacedField(field: string, trigger: string): boolean {
  // Generic webhook conditions name payload keys, which may be called anything.
  const only = EVENT_CONDITION_FIELDS[field];
  return !!only && !(only as readonly string[]).includes(trigger) && trigger !== "webhook.received";
}

/**
 * What `ticket.field_changed` can watch, besides custom fields (`custom:<key>`).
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

export type EvaluableTicket = {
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
  /** Fields the triggering edit changed (`ticket.field_changed`). */
  changedFields?: string[];
  /** The new comment (`comment.added`). */
  commentAuthor?: string;
  commentText?: string;
  /** The opened PR/MR is a draft (`pr.opened`). */
  prDraft?: boolean;
  /** Linked PRs/MRs still open or in draft, after this event (`pr.*`). */
  openPullRequests?: number;
  /** Extra payload fields (generic webhooks, G9): condition fields fall back to these. */
  [key: string]: unknown;
};

function fieldValue(ticket: EvaluableTicket, field: string): unknown {
  if (field.startsWith("custom:")) return ticket.custom[field.slice("custom:".length)] ?? null;
  if (field === "label") return ticket.labels;
  if (field === "status") return ticket.status;
  if (field === "category") return ticket.category;
  if (field === "type") return ticket.type;
  if (field === "priority") return ticket.priority;
  if (field === "assigneeId" || field === "assignee") return ticket.assigneeId;
  if (field === "sprintId" || field === "sprint") return ticket.sprintId;
  if (field === "releaseId" || field === "release") return ticket.releaseId;
  if (field === "componentId" || field === "component") return ticket.componentId;
  if (field === "dueDate" || field === "due") return ticket.dueDate;
  // Generic webhook payloads (G9): condition fields read payload keys.
  return ticket[field];
}

function equals(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || left === undefined || right === null || right === undefined) return false;
  if (typeof left === "string" && typeof right === "string") return left.toLowerCase() === right.toLowerCase();
  return String(left) === String(right);
}

export function matchesCondition(ticket: EvaluableTicket, condition: Condition): boolean {
  const actual = fieldValue(ticket, condition.field);
  if (actual === undefined && condition.field !== "changedField") return false;
  if (condition.field === "label") {
    const wanted = String(condition.value ?? "");
    const present = ticket.labels.includes(wanted) || ticket.labelIds.includes(wanted);
    return condition.op === "neq" ? !present : present;
  }
  if (condition.field === "changedField") {
    const changed = (ticket.changedFields ?? []).includes(String(condition.value ?? ""));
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
      return (
        typeof actual === "string" && typeof condition.value === "string" && actual.toLowerCase().includes(condition.value.toLowerCase())
      );
  }
}

export function matchesConditions(ticket: EvaluableTicket, conditions: ConditionEntry[]): boolean {
  return conditions.every((entry) =>
    isGroup(entry) ? entry.any.some((condition) => matchesCondition(ticket, condition)) : matchesCondition(ticket, entry),
  );
}
