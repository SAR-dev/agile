import type { Condition } from "./evaluate";

/** Client-safe mirror of the server's AutomationAction (no db imports here). */
export type RecipeAction = { type: string; [key: string]: unknown };

/**
 * One-click automation starters (B5 recipe gallery). Pure data, client-safe
 * (no server imports), so the settings client can offer them directly; the
 * translated name/description live in the workspace messages keyed by `id`.
 */
export type AutomationRecipe = {
  id: string;
  trigger: string;
  conditions: Condition[];
  actions: RecipeAction[];
};

export const AUTOMATION_RECIPES: AutomationRecipe[] = [
  {
    id: "assign-to-creator",
    trigger: "ticket.created",
    conditions: [],
    actions: [{ type: "assign", assigneeId: "reporter" }],
  },
  {
    id: "due-soon-notify",
    trigger: "due_date_approaching",
    conditions: [{ field: "dueWithinDays", op: "eq", value: 1 }],
    actions: [{ type: "add_comment", body: "Due soon — please take a look." }],
  },
  {
    id: "epic-done-cascade",
    trigger: "ticket.status_changed",
    conditions: [
      { field: "category", op: "eq", value: "done" },
      { field: "type", op: "eq", value: "epic" },
    ],
    actions: [{ type: "complete_children" }],
  },
  {
    id: "subtask-estimate-rollup",
    trigger: "ticket.created",
    conditions: [{ field: "type", op: "eq", value: "subtask" }],
    actions: [{ type: "rollup_estimate" }],
  },
  {
    id: "start-work",
    trigger: "manual",
    conditions: [],
    actions: [{ type: "set_status", status: "in_progress" }],
  },
  {
    id: "triage-bug",
    trigger: "manual",
    conditions: [{ field: "type", op: "eq", value: "bug" }],
    actions: [
      { type: "set_field", field: "priority", value: "highest" },
      { type: "add_comment", body: "Triaged — marked highest priority." },
    ],
  },
  {
    id: "pr-merged-done",
    trigger: "pr.merged",
    conditions: [],
    actions: [{ type: "set_status", status: "done" }],
  },
  {
    id: "pr-opened-progress",
    trigger: "pr.opened",
    conditions: [],
    actions: [{ type: "set_status", status: "in_progress" }],
  },
  {
    id: "pr-checks-failed-comment",
    trigger: "pr.checks_failed",
    conditions: [],
    actions: [{ type: "add_comment", body: "Checks failed on the linked pull request — please take a look." }],
  },
  {
    id: "hot-bug-comment",
    trigger: "ticket.created",
    conditions: [
      { field: "type", op: "eq", value: "bug" },
      { field: "priority", op: "eq", value: "highest" },
    ],
    actions: [{ type: "add_comment", body: "Hot bug — please triage." }],
  },
];
