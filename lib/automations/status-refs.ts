/** The status keys a rule names. Client-safe: the server validates with it and the rule list flags with it. */
import { blockConditions, type ConditionEntry, conditionLeaves, flattenActions } from "./tree";

type ActionNode = { type: string; [key: string]: unknown };

export function statusRefs(
  trigger: string,
  conditions: ConditionEntry[],
  actions: ActionNode[],
): { actions: string[]; conditions: string[] } {
  // Webhook conditions name payload keys, so a `status` there is not a ticket status.
  const leaves = trigger === "webhook.received" ? [] : conditionLeaves([...conditions, ...blockConditions(actions)]);
  return {
    actions: flattenActions(actions)
      .filter((action) => action.type === "set_status")
      .map((action) => String(action.status)),
    conditions: leaves
      .filter((leaf) => leaf.field === "status" && (leaf.op === "eq" || leaf.op === "neq"))
      .map((leaf) => leaf.value)
      .filter((value): value is string => typeof value === "string" && value !== ""),
  };
}

/** Named statuses that are not in `known` (the active status keys). */
export function missingStatuses(
  rule: { trigger: string; conditions: ConditionEntry[]; actions: ActionNode[] },
  known: readonly string[],
): string[] {
  const refs = statusRefs(rule.trigger, rule.conditions, rule.actions);
  return [...new Set([...refs.actions, ...refs.conditions])].filter((key) => !known.includes(key));
}
