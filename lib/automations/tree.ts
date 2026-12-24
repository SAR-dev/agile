/**
 * The nested parts of a rule: `any` condition groups and the `if` / `for_each`
 * action blocks. A flat list keeps its old meaning. Client-safe.
 */
import type { Condition } from "./evaluate";

export type ConditionGroup = { any: Condition[] };
export type ConditionEntry = Condition | ConditionGroup;

export const FOR_EACH_TARGETS = ["subtasks", "parent", "linked"] as const;
export type ForEachTarget = (typeof FOR_EACH_TARGETS)[number];

/** Conditions and actions are each limited to this many per rule, nested ones included. */
export const MAX_RULE_ITEMS = 20;
/** A block inside a block is allowed, a third level is not. */
export const MAX_BLOCK_DEPTH = 2;
/** Related tickets one run may visit, over all its `for_each` blocks. */
export const MAX_FOR_EACH_TICKETS = 100;

type ActionNode = { type: string; [key: string]: unknown };

export function isGroup(entry: ConditionEntry): entry is ConditionGroup {
  return "any" in entry;
}

export const conditionLeaves = (entries: ConditionEntry[]): Condition[] =>
  entries.flatMap((entry) => (isGroup(entry) ? entry.any : [entry]));

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** Every action, blocks and their contents included, in the order written. */
export function flattenActions<A extends ActionNode>(actions: A[]): A[] {
  return actions.flatMap((action) => [
    action,
    ...flattenActions(list<A>(action.then)),
    ...flattenActions(list<A>(action.else)),
    ...flattenActions(list<A>(action.actions)),
  ]);
}

/** The conditions of every `if` block. */
export function blockConditions(actions: ActionNode[]): ConditionEntry[] {
  return flattenActions(actions).flatMap((action) => (action.type === "if" ? list<ConditionEntry>(action.conditions) : []));
}
