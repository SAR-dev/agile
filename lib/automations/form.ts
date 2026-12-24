import type { ScheduleValue } from "@/lib/schedule";
import { decodeParams, encodeParams, hasRequiredParams, isParamAction, PARAM_KEYS } from "./action-params";
import { unknownInAction, unknownPlaceholders } from "./placeholders";

/**
 * Pure, client-safe mapping between a stored rule and the editable form rows.
 * The rule builder cannot show every stored shape (webhook payloads, schedule
 * conditions, template actions, numbers), so each row keeps the entry it was
 * loaded from: an untouched row is saved back exactly as it was.
 */
export type ConditionOperator = "equals" | "notEquals" | "contains" | "before" | "after";

export type StoredCondition = { field: string; op: string; value: unknown };
export type StoredConditionEntry = StoredCondition | { any: StoredCondition[] };
export type StoredAction = { type: string; [key: string]: unknown };

export type ConditionRow = {
  id: string;
  field: string;
  operator: ConditionOperator;
  value: string;
  source?: StoredCondition;
  /** Shown read-only: the builder has no editor for this entry. */
  locked?: boolean;
  /** An "any of" group; the row's own field and value are then unused. */
  any?: ConditionRow[];
};
export type ActionRow = {
  id: string;
  action: string;
  /** For `for_each`, the target. */
  value: string;
  source?: StoredAction;
  locked?: boolean;
  /** `if`: what to test and the two branches. */
  conditions?: ConditionRow[];
  then?: ActionRow[];
  else?: ActionRow[];
  /** `for_each`: what to do on each ticket. */
  actions?: ActionRow[];
};

export type CustomFieldKinds = Record<string, string>;

const BUILDER_TO_OP: Record<ConditionOperator, string> = {
  equals: "eq",
  notEquals: "neq",
  contains: "contains",
  before: "before",
  after: "after",
};
const OP_TO_BUILDER: Record<string, ConditionOperator> = {
  eq: "equals",
  neq: "notEquals",
  contains: "contains",
  before: "before",
  after: "after",
};

let rowSeq = 0;
const nextRowId = (prefix: string) => `${prefix}-loaded-${rowSeq++}`;

const text = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
};

/** Splits a `field:value` builder value; custom field names carry their own colon. */
export function splitSetField(value: string): { field: string; value: string } {
  const from = value.startsWith("custom:") ? "custom:".length : 0;
  const separator = value.indexOf(":", from);
  return separator === -1 ? { field: value, value: "" } : { field: value.slice(0, separator), value: value.slice(separator + 1) };
}

function actionValue(action: StoredAction): string {
  if (isParamAction(action.type)) return encodeParams(action.type, action);
  switch (action.type) {
    case "set_status":
      return text(action.status);
    case "set_field":
      return `${text(action.field)}:${text(action.value)}`;
    case "assign":
      return text(action.assigneeId);
    case "add_comment":
      return text(action.body);
    case "add_label":
    case "remove_label":
      return text(action.label);
    case "call_webhook":
      return text(action.event);
    case "create_from_template":
      return text(action.templateId);
    case "for_each":
      return text(action.target);
    default:
      return "";
  }
}

export function toConditionRows(conditions: StoredConditionEntry[]): ConditionRow[] {
  return conditions.map((condition) =>
    "any" in condition
      ? { id: nextRowId("group"), field: "", operator: "equals", value: "", any: toConditionRows(condition.any) }
      : leafRow(condition),
  );
}

function leafRow(condition: StoredCondition): ConditionRow {
  return {
    id: nextRowId("cond"),
    field: condition.field,
    operator: OP_TO_BUILDER[condition.op] ?? "equals",
    value: text(condition.value),
    source: condition,
    locked: condition.field === "schedule" || (typeof condition.value === "object" && condition.value !== null),
  };
}

function blockRows(action: StoredAction): Partial<ActionRow> {
  const rows = (value: unknown) => toActionRows((value ?? []) as StoredAction[]);
  if (action.type === "for_each") return { actions: rows(action.actions) };
  if (action.type !== "if") return {};
  return {
    conditions: toConditionRows((action.conditions ?? []) as StoredConditionEntry[]),
    // biome-ignore lint/suspicious/noThenProperty: `then` is the stored name of an `if` block's branch
    then: rows(action.then),
    else: rows(action.else),
  };
}

export function toActionRows(actions: StoredAction[]): ActionRow[] {
  return actions.map((action) => ({
    id: nextRowId("act"),
    action: action.type,
    value: actionValue(action),
    source: action,
    locked: action.type === "create_from_template",
    ...blockRows(action),
  }));
}

function untouchedCondition(row: ConditionRow): boolean {
  const source = row.source;
  return !!source && row.field === source.field && BUILDER_TO_OP[row.operator] === source.op && row.value === text(source.value);
}

const isEstimate = (value: string): boolean => value.trim() !== "" && Number(value) >= 0 && Number(value) <= 99999;

/** The schedule editor's value as a condition row, so it saves like any other condition. */
export function scheduleRow(value: ScheduleValue, id = nextRowId("schedule")): ConditionRow {
  const source = { field: "schedule", op: "eq", value };
  return { id, field: source.field, operator: "equals", value: text(value), source, locked: true };
}

/** A row the person still has to finish. Saving one would silently change what the rule matches. */
export function isIncompleteCondition(row: ConditionRow): boolean {
  if (row.any) return row.any.length === 0 || row.any.some(isIncompleteCondition);
  if (!row.field) return true;
  if (row.value !== "") return false;
  // A stored empty value ("has no assignee") stays valid while the field is the same.
  return !(row.source && row.source.field === row.field && text(row.source.value) === "");
}

export function isIncompleteAction(row: ActionRow): boolean {
  if (!row.action) return true;
  if (row.action === "if") {
    const { conditions = [], then = [], else: otherwise = [] } = row;
    const branches = [...then, ...otherwise];
    return !conditions.length || !branches.length || conditions.some(isIncompleteCondition) || branches.some(isIncompleteAction);
  }
  if (row.action === "for_each") return !row.value || !row.actions?.length || row.actions.some(isIncompleteAction);
  if (row.source && row.action === row.source.type && row.value === actionValue(row.source)) return false;
  if (row.action === "complete_children" || row.action === "rollup_estimate") return false;
  if (isParamAction(row.action)) {
    const params = decodeParams(row.value);
    return !hasRequiredParams(row.action, params) || unknownInAction(row.action, params).length > 0;
  }
  if (row.action === "add_comment" && unknownPlaceholders(row.value).length > 0) return true;
  if (row.action === "set_field") {
    const { field, value } = splitSetField(row.value);
    if (field === "estimate") return !isEstimate(value);
    return !field || !value.trim();
  }
  return !row.value.trim();
}

/** Unfinished rows are left out, so a dry run can ignore a row still being filled in. */
export function fromConditionRows(rows: ConditionRow[]): StoredConditionEntry[] {
  return rows.flatMap((row): StoredConditionEntry[] => {
    if (row.any) {
      const any = fromConditionRows(row.any) as StoredCondition[];
      return any.length ? [{ any }] : [];
    }
    if (row.source && untouchedCondition(row)) return [row.source];
    if (isIncompleteCondition(row)) return [];
    const value = row.value === "" ? null : row.field === "dueWithinDays" ? Number(row.value) || 0 : row.value;
    return [{ field: row.field, op: BUILDER_TO_OP[row.operator], value }];
  });
}

/** Number and checkbox custom fields reject strings, so convert by the field's kind. */
function customValue(field: string, value: string, kinds: CustomFieldKinds): unknown {
  if (field === "estimate") return Number(value);
  if (!field.startsWith("custom:")) return value;
  const kind = kinds[field.slice("custom:".length)];
  if (kind === "number" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  if (kind === "checkbox") return value === "true";
  return value;
}

function buildAction(row: ActionRow, kinds: CustomFieldKinds): StoredAction {
  if (isParamAction(row.action)) {
    const params = decodeParams(encodeParams(row.action, decodeParams(row.value)));
    return { type: row.action, ...params };
  }
  switch (row.action) {
    case "set_status":
      return { type: "set_status", status: row.value };
    case "set_field": {
      const { field, value } = splitSetField(row.value);
      return { type: "set_field", field, value: customValue(field, value, kinds) };
    }
    case "assign":
      return { type: "assign", assigneeId: row.value };
    case "add_comment":
      return { type: "add_comment", body: row.value };
    case "call_webhook":
      return { type: "call_webhook", event: row.value };
    case "add_label":
    case "remove_label":
      return { type: row.action, label: row.value };
    case "create_from_template":
      return { type: "create_from_template", templateId: row.value };
    default:
      return { type: row.action };
  }
}

export function fromActionRows(rows: ActionRow[], kinds: CustomFieldKinds = {}): StoredAction[] {
  return rows.map((row) => {
    // Blocks are rebuilt from their rows; untouched rows inside keep their stored form.
    if (row.action === "if") {
      return {
        type: "if",
        conditions: fromConditionRows(row.conditions ?? []),
        // biome-ignore lint/suspicious/noThenProperty: `then` is the stored name of an `if` block's branch
        then: fromActionRows(row.then ?? [], kinds),
        else: fromActionRows(row.else ?? [], kinds),
      };
    }
    if (row.action === "for_each") return { type: "for_each", target: row.value, actions: fromActionRows(row.actions ?? [], kinds) };
    const source = row.source && row.source.type === row.action ? row.source : undefined;
    if (source && row.value === actionValue(source)) return source;
    // Keys the builder does not edit (a webhook payload) survive an edit of the same action.
    const kept = source ? { ...source } : undefined;
    // A cleared setting must not come back from the stored entry.
    if (kept && isParamAction(kept.type)) for (const key of PARAM_KEYS[kept.type]) delete kept[key];
    return { ...kept, ...buildAction(row, kinds) };
  });
}

/** JSON with sorted object keys: jsonb does not keep key order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, entry) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : 1)))
      : entry,
  );
}

export type RuleDraft = {
  name: string;
  trigger: string;
  conditions: StoredConditionEntry[];
  actions: StoredAction[];
  /** Null or absent: the whole workspace. */
  projectId?: string | null;
  /** Null or absent: the creator. */
  actorId?: string | null;
};

/** Every single condition in the form, those inside groups and `if` blocks included. */
export function conditionRowLeaves(conditions: ConditionRow[], actions: ActionRow[] = []): ConditionRow[] {
  const leaves = conditions.flatMap((row) => row.any ?? [row]);
  const nested = actions.flatMap((row) =>
    conditionRowLeaves(row.conditions ?? [], [...(row.then ?? []), ...(row.else ?? []), ...(row.actions ?? [])]),
  );
  return [...leaves, ...nested];
}

/**
 * Only the parts that differ. Sending unchanged conditions would make a
 * schedule rule recompute its next run, which could create today's ticket twice.
 */
export function changedRuleFields(original: RuleDraft, next: RuleDraft): Partial<RuleDraft> {
  const patch: Partial<RuleDraft> = {};
  if (next.name !== original.name) patch.name = next.name;
  if (next.trigger !== original.trigger) patch.trigger = next.trigger;
  if ((next.projectId ?? null) !== (original.projectId ?? null)) patch.projectId = next.projectId ?? null;
  if ((next.actorId ?? null) !== (original.actorId ?? null)) patch.actorId = next.actorId ?? null;
  if (canonical(next.conditions) !== canonical(original.conditions)) patch.conditions = next.conditions;
  if (canonical(next.actions) !== canonical(original.actions)) patch.actions = next.actions;
  return patch;
}
