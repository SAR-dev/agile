/**
 * Shape checks for stored conditions and actions, including `any` groups and
 * the `if` / `for_each` blocks. Database references are checked separately in
 * `action-validation.ts`.
 */
import { ValidationError } from "@/lib/errors";
import { checkActionValues } from "./action-validation";
import type { Condition } from "./evaluate";
import type { AutomationAction } from "./service";
import {
  blockConditions,
  type ConditionEntry,
  conditionLeaves,
  FOR_EACH_TARGETS,
  flattenActions,
  MAX_BLOCK_DEPTH,
  MAX_RULE_ITEMS,
} from "./tree";

export const AUTOMATION_ACTION_TYPES = [
  "set_status",
  "set_field",
  "assign",
  "add_comment",
  "call_webhook",
  "complete_children",
  "rollup_estimate",
  "create_from_template",
  "create_ticket",
  "add_label",
  "remove_label",
  "notify",
  "send_chat_message",
  "link_ticket",
  "if",
  "for_each",
] as const;

const OPS = ["eq", "neq", "contains", "before", "after"] as const;
/** These steer the scheduled scans, so they only work as plain top-level conditions. */
const SCAN_FIELDS = ["dueWithinDays", "schedule"];
const SET_FIELDS = [
  "priority",
  "sprintId",
  "releaseId",
  "componentId",
  "dueDate",
  "assigneeId",
  "title",
  "description",
  "startDate",
  "estimate",
];

const badCondition = (message: string) => new ValidationError(message, { conditions: "invalid" });
const badAction = (message: string) => new ValidationError(message, { actions: "invalid" });

function normalizeLeaf(raw: unknown, label: string, nested: boolean): Condition {
  const condition = (raw ?? {}) as Record<string, unknown>;
  const field = typeof condition.field === "string" ? condition.field.trim() : "";
  const op = condition.op;
  if (!field) throw badCondition(`${label} needs a field`);
  if (!(OPS as readonly unknown[]).includes(op)) throw badCondition(`${label} has an unknown operator`);
  if (nested && SCAN_FIELDS.includes(field)) throw badCondition(`${label}: ${field} cannot be used in a group or an if block`);
  return { field, op: op as Condition["op"], value: condition.value ?? null };
}

function normalizeEntries(raw: unknown, nested: boolean): ConditionEntry[] {
  if (!Array.isArray(raw)) throw badCondition("Conditions must be an array");
  return raw.map((entry, index) => {
    const label = `Condition ${index + 1}`;
    if (!entry || typeof entry !== "object" || !("any" in entry)) return normalizeLeaf(entry, label, nested);
    const group = (entry as { any: unknown }).any;
    if (!Array.isArray(group) || group.length === 0) throw badCondition(`${label} needs at least one condition in its group`);
    return { any: group.map((leaf) => normalizeLeaf(leaf, label, true)) };
  });
}

function checkConditionCount(entries: ConditionEntry[]) {
  if (conditionLeaves(entries).length > MAX_RULE_ITEMS) throw badCondition(`A rule can have at most ${MAX_RULE_ITEMS} conditions`);
}

export function normalizeConditions(raw: unknown): ConditionEntry[] {
  const entries = normalizeEntries(raw, false);
  checkConditionCount(entries);
  return entries;
}

function normalizeSimple(action: Record<string, unknown>, kind: AutomationAction["type"], index: number): AutomationAction {
  const need = (key: string) => {
    if (action[key] === undefined || action[key] === "") throw badAction(`Action ${index + 1} (${kind}) needs ${key}`);
  };
  if (kind === "set_status") need("status");
  if (kind === "set_field") {
    need("field");
    if (!("value" in action)) need("value");
    const field = String(action.field);
    if (!SET_FIELDS.includes(field) && !field.startsWith("custom:")) throw badAction(`Action ${index + 1} (set_field) cannot set ${field}`);
  }
  if (kind === "assign") need("assigneeId");
  if (kind === "add_comment") need("body");
  if (kind === "create_from_template") {
    need("templateId");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(action.templateId))) {
      throw badAction(`Action ${index + 1} (create_from_template) needs a template id`);
    }
  }
  checkActionValues(action as AutomationAction, index);
  return action as AutomationAction;
}

/** `created` is shared along one path, so a later `link_ticket` knows a `create_ticket` came first. */
function normalizeList(raw: unknown[], depth: number, seen: { created: boolean }): AutomationAction[] {
  return raw.map((entry, index) => {
    const action = (entry ?? {}) as Record<string, unknown>;
    const type = action.type;
    if (!(AUTOMATION_ACTION_TYPES as readonly unknown[]).includes(type)) throw badAction(`Action ${index + 1} has an unknown type`);
    const kind = type as AutomationAction["type"];
    if (kind !== "if" && kind !== "for_each") {
      if (kind === "link_ticket" && action.source === "created" && !seen.created) {
        throw badAction(`Action ${index + 1} (link_ticket) needs a create_ticket action before it`);
      }
      if (kind === "create_ticket") seen.created = true;
      return normalizeSimple(action, kind, index);
    }
    if (depth >= MAX_BLOCK_DEPTH) throw badAction(`Blocks can be nested ${MAX_BLOCK_DEPTH} levels deep`);
    const children = (value: unknown, state = seen) => normalizeList(Array.isArray(value) ? value : [], depth + 1, state);
    if (kind === "for_each") {
      if (!(FOR_EACH_TARGETS as readonly unknown[]).includes(action.target)) {
        throw badAction(`Action ${index + 1} (for_each) has an unknown target`);
      }
      // Each related ticket has its own "created" ticket, so nothing carries out of the loop.
      const actions = children(action.actions, { ...seen });
      if (actions.length === 0) throw badAction(`Action ${index + 1} (for_each) needs at least one action`);
      return { type: kind, target: action.target, actions };
    }
    const conditions = normalizeEntries(action.conditions ?? [], true);
    if (conditions.length === 0) throw badAction(`Action ${index + 1} (if) needs a condition`);
    const then = children(action.then);
    const otherwise = children(action.else);
    if (then.length === 0 && otherwise.length === 0) throw badAction(`Action ${index + 1} (if) needs at least one action`);
    return { type: kind, conditions, then, else: otherwise };
  });
}

export function normalizeActions(raw: unknown): AutomationAction[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("A rule needs at least one action", { actions: "required" });
  const actions = normalizeList(raw, 0, { created: false });
  if (flattenActions(actions).length > MAX_RULE_ITEMS) throw badAction(`A rule can have at most ${MAX_RULE_ITEMS} actions`);
  checkConditionCount(blockConditions(actions));
  return actions;
}
