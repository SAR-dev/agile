/**
 * Client-safe handling of the actions that carry more than one setting. The
 * builder keeps a row's value as one string, so these are held as JSON there.
 */
export const NOTIFY_TARGETS = ["assignee", "reporter", "watchers"] as const;
export const LINK_SOURCES = ["trigger", "created"] as const;
/** What a `link_ticket` action means when it leaves these out. */
export const DEFAULT_LINK = { source: "trigger", relation: "relates to" } as const;

/** The settings the builder edits, in the order they are written. */
export const PARAM_KEYS = {
  create_ticket: ["ticketType", "title", "description", "priority", "assigneeId", "asSubtask"],
  notify: ["to", "message"],
  send_chat_message: ["subscriptionId", "message"],
  link_ticket: ["source", "relation", "targetKey"],
} as const;

export type ParamActionType = keyof typeof PARAM_KEYS;

const REQUIRED: Record<ParamActionType, readonly string[]> = {
  create_ticket: ["ticketType", "title"],
  notify: ["to", "message"],
  send_chat_message: ["subscriptionId", "message"],
  link_ticket: ["targetKey"],
};

export function isParamAction(type: string): type is ParamActionType {
  return Object.hasOwn(PARAM_KEYS, type);
}

/** Unset settings are left out, so a cleared one is not stored as an empty string. */
export function encodeParams(type: ParamActionType, params: Record<string, unknown>): string {
  const entries = PARAM_KEYS[type].flatMap((key) => {
    const value = params[key];
    return value === undefined || value === null || value === "" || value === false ? [] : [[key, value] as const];
  });
  return JSON.stringify(Object.fromEntries(entries));
}

export function decodeParams(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    // A new row starts with an empty value.
    return {};
  }
}

export function hasRequiredParams(type: ParamActionType, params: Record<string, unknown>): boolean {
  const filled = REQUIRED[type].every((key) => String(params[key] ?? "").trim() !== "");
  if (type !== "link_ticket" || !filled) return filled;
  return /^[A-Z][A-Z0-9]*-\d+$/.test(String(params.targetKey));
}
