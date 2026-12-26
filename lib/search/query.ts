/**
 * JQL-lite query text → structured filter model (roadmap Phase 5).
 *
 * Pure parser: no SQL is ever built from raw text. Known `key:value` tokens
 * become filters; anything else (unknown keys, invalid values, bare words)
 * falls back to full-text words. Quotes group phrases: `label:"needs review"`.
 *
 * Supported keys: `key:`, `assignee:` (`me`, a member name/token/email, or
 * `unassigned`; resolved tolerantly in ./resolve), `status:` (key or display
 * name, punctuation-insensitive),
 * `category:` (todo|doing|done), `label:` (repeatable), `sprint:` (state or
 * name), `type:`, `release:`, `component:`, `parent:` (ticket key or epic
 * title), `due:` (overdue|none|week|today|YYYY-MM-DD) and `field_<key>:` for
 * custom-field equality, and `priority:` (highest … lowest).
 */

export type ParsedFieldFilter = { key: string; value: string };

export type ParsedSearch = {
  /** Remaining full-text words, space-joined. */
  text: string;
  ticketKey?: { projectKey: string; number: number };
  assignee?: string;
  status?: string;
  category?: "todo" | "doing" | "done";
  labels: string[];
  sprint?: string;
  type?: string;
  release?: string;
  component?: string;
  parent?: string;
  /** Validated due spec: overdue | none | week | today | ISO date. */
  due?: string;
  priority?: (typeof PRIORITIES)[number];
  fields: ParsedFieldFilter[];
  /** Who `assignee:me` means; set when the filters are stored and re-run by others (baselines). */
  meUserId?: string;
};

const PRIORITIES = ["highest", "high", "medium", "low", "lowest"] as const;
const CATEGORIES = ["todo", "doing", "done"] as const;
const DUE_SPECS = ["overdue", "none", "week", "today"] as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEY_RE = /^([A-Za-z][A-Za-z0-9]*)-(\d+)$/;

/** Splits on whitespace, keeping double-quoted spans (quotes stripped) as one token. */
function tokenize(q: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inQuotes = false;
  let started = false;
  for (const ch of q) {
    if (ch === '"') {
      inQuotes = !inQuotes;
      started = true;
      continue;
    }
    if (!inQuotes && /\s/.test(ch)) {
      if (started) tokens.push(current);
      current = "";
      started = false;
      continue;
    }
    current += ch;
    started = true;
  }
  if (started) tokens.push(current);
  return tokens;
}

function isValidDue(value: string): boolean {
  if ((DUE_SPECS as readonly string[]).includes(value)) return true;
  return DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function parseSearchQuery(q: string): ParsedSearch {
  const out: ParsedSearch = { text: "", labels: [], fields: [] };
  const words: string[] = [];
  for (const token of tokenize(q)) {
    const match = /^([A-Za-z][A-Za-z0-9_]*):(.*)$/.exec(token);
    if (!match) {
      words.push(token);
      continue;
    }
    const [, rawKey, value] = match;
    const key = rawKey.toLowerCase();
    const asText = () => words.push(token);
    if (value.trim() === "") {
      asText();
      continue;
    }
    if (key.startsWith("field_")) {
      const fieldKey = key.slice("field_".length);
      if (!fieldKey) asText();
      else out.fields.push({ key: fieldKey, value: value.trim() });
      continue;
    }
    switch (key) {
      case "key": {
        const keyMatch = KEY_RE.exec(value.trim());
        if (keyMatch?.[1] && keyMatch[2]) out.ticketKey = { projectKey: keyMatch[1].toUpperCase(), number: Number(keyMatch[2]) };
        else asText();
        break;
      }
      case "assignee":
        out.assignee = value.trim();
        break;
      case "status":
        out.status = value.trim();
        break;
      case "priority": {
        const priority = value.trim().toLowerCase();
        if ((PRIORITIES as readonly string[]).includes(priority)) out.priority = priority as ParsedSearch["priority"];
        else asText();
        break;
      }
      case "category": {
        const category = value.trim().toLowerCase();
        if ((CATEGORIES as readonly string[]).includes(category)) out.category = category as ParsedSearch["category"];
        else asText();
        break;
      }
      case "label":
        out.labels.push(value.trim());
        break;
      case "sprint":
        out.sprint = value.trim();
        break;
      case "type":
        out.type = value.trim();
        break;
      case "release":
        out.release = value.trim();
        break;
      case "component":
        out.component = value.trim();
        break;
      case "parent":
        out.parent = value.trim();
        break;
      case "due": {
        const due = value.trim().toLowerCase();
        if (isValidDue(due)) out.due = due;
        else asText();
        break;
      }
      default:
        asText();
    }
  }
  out.text = words.join(" ").trim();
  return out;
}

/** Whether any token became a filter, so the query is more than plain text. */
export function isStructuredQuery({ text: _text, meUserId: _me, labels, fields, ...filters }: ParsedSearch): boolean {
  return labels.length > 0 || fields.length > 0 || Object.values(filters).some((value) => value !== undefined);
}

/** Whether the search box waits for Enter: a known key is being typed, even with no value yet. */
export function waitsForEnter(q: string): boolean {
  return /(^|\s)"?(key|assignee|status|category|label|sprint|type|release|component|parent|due|priority|field_\w+):/i.test(q);
}

/**
 * Coerces a raw query value to the typed jsonb value a custom field of the
 * given kind stores. Returns `{ ok: false }` when the text cannot be that kind.
 */
export function coerceFieldValue(kind: string, raw: string): { ok: true; value: unknown } | { ok: false } {
  const value = raw.trim();
  switch (kind) {
    case "number": {
      const parsed = Number(value);
      return value !== "" && Number.isFinite(parsed) ? { ok: true, value: parsed } : { ok: false };
    }
    case "checkbox":
      return value === "true" || value === "false" ? { ok: true, value: value === "true" } : { ok: false };
    case "date":
      return DATE_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? { ok: true, value } : { ok: false };
    default:
      // text | select | user store plain strings.
      return { ok: true, value };
  }
}
