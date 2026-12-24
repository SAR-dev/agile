export const PRIORITIES = ["highest", "high", "medium", "low", "lowest"] as const;
export const STATUS_CATEGORIES = ["todo", "doing", "done"] as const;

/** Actions the builder can add, with their message keys. `create_from_template` is made in project settings. */
export const AUTOMATION_ACTION_LABELS = [
  ["set_status", "ruleActionSetStatus"],
  ["set_field", "ruleActionSetField"],
  ["assign", "ruleActionAssign"],
  ["add_comment", "ruleActionAddComment"],
  ["call_webhook", "ruleActionCallWebhook"],
  ["complete_children", "ruleActionCompleteChildren"],
  ["rollup_estimate", "ruleActionRollupEstimate"],
  ["create_ticket", "ruleActionCreateTicket"],
  ["add_label", "ruleActionAddLabel"],
  ["remove_label", "ruleActionRemoveLabel"],
  ["notify", "ruleActionNotify"],
  ["send_chat_message", "ruleActionSendChat"],
  ["link_ticket", "ruleActionLinkTicket"],
  ["if", "ruleActionIf"],
  ["for_each", "ruleActionForEach"],
] as const;

export const LINK_RELATIONS = [
  ["relates to", "ruleRelationRelates"],
  ["blocks", "ruleRelationBlocks"],
  ["is blocked by", "ruleRelationBlockedBy"],
  ["duplicates", "ruleRelationDuplicates"],
  ["is duplicated by", "ruleRelationDuplicatedBy"],
] as const;

/** Why the system switched a rule off (`ActorProblem`), with its message key. */
export const DISABLED_REASONS = {
  actor_left: "ruleDisabledActorLeft",
  actor_deactivated: "ruleDisabledActorDeactivated",
  actor_no_access: "ruleDisabledActorNoAccess",
} as const;
