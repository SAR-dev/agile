/**
 * `{{name}}` placeholders in rule text: a fixed list, looked up by name. Nothing
 * here evaluates anything. Client-safe (no server imports), so the builder's
 * preview and the save check agree with the engine.
 */
export const PLACEHOLDERS = [
  "ticket.key",
  "ticket.title",
  "ticket.status",
  "ticket.priority",
  "reporter.name",
  "assignee.name",
  "actor.name",
  "today",
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];
export type PlaceholderValues = Record<Placeholder, string>;

/** The action settings that are filled in; every other setting is used as written. */
const PLACEHOLDER_SETTINGS: Record<string, readonly string[]> = {
  add_comment: ["body"],
  create_ticket: ["title", "description"],
  notify: ["message"],
  send_chat_message: ["message"],
};

/** Where a value ends up, which decides how it is escaped. */
export type Destination = "text" | "comment" | "slack" | "discord" | "teams";

const TOKEN = /\{\{([^{}]*)\}\}/g;
const isPlaceholder = (name: string): name is Placeholder => (PLACEHOLDERS as readonly string[]).includes(name);

export const placeholderToken = (name: Placeholder): string => `{{${name}}}`;

export function hasPlaceholders(text: string): boolean {
  return text.search(TOKEN) !== -1;
}

export function unknownPlaceholders(text: string): string[] {
  const found = [...text.matchAll(TOKEN)].filter((match) => !isPlaceholder((match[1] ?? "").trim()));
  return [...new Set(found.map((match) => match[0]))];
}

/** Unknown placeholders across the filled settings of one action. */
export function unknownInAction(type: string, settings: Record<string, unknown>): string[] {
  return (PLACEHOLDER_SETTINGS[type] ?? []).flatMap((key) => {
    const value = settings[key];
    return typeof value === "string" ? unknownPlaceholders(value) : [];
  });
}

/**
 * Values are people's own text (titles, names). Only they are escaped, never
 * the rule author's template.
 */
function escapeValue(value: string, destination: Destination): string {
  const line = value.replace(/\s+/g, " ").trim();
  // A zero-width space stops a title such as "ask @sam" from mentioning Sam.
  if (destination === "comment") return line.replaceAll("@", "@\u200b");
  // Slack is escaped as a whole when the body is built (`chatBody`).
  if (destination === "discord" || destination === "teams") return line.replace(/[\\`*_~|[\]]/g, "\\$&");
  return line;
}

/** Cuts to `max` without splitting a surrogate pair. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
}

/**
 * One pass, so a value that looks like a placeholder is not expanded. Text
 * without placeholders comes back untouched, as stored rules expect; unknown
 * ones (saved before this check) stay as written.
 */
export function renderPlaceholders(text: string, values: PlaceholderValues, destination: Destination, max: number): string {
  if (!hasPlaceholders(text)) return text;
  const filled = text.replace(TOKEN, (token, raw: string) => {
    const name = raw.trim();
    return isPlaceholder(name) ? escapeValue(values[name], destination) : token;
  });
  return clip(filled, max);
}
