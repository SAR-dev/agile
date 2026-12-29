/**
 * The client-side twin of the server filter model in `read-model.ts`: the board
 * filters its already-loaded sprint tickets in the browser, so it shares this
 * predicate instead of growing its own copy of the semantics. Server lists
 * execute the id-based `TicketFilters` model in SQL; the JQL-lite parser
 * (`lib/search/query.ts`) produces the name-based model that the search
 * service resolves to ids before execution.
 */

export type ClientTicketLike = {
  key: string;
  title: string;
  labels: string[];
  assigneeId: string | null;
  type: string;
  epicTitle: string | null;
  blocked: boolean;
};

export type ClientFilterModel = {
  text?: string;
  /** Within a list any value matches; the lists and toggles combine with AND. */
  assigneeIds?: string[];
  labels?: string[];
  typeKeys?: string[];
  epicTitles?: string[];
  /** "My tickets": one more assignee choice, so it widens `assigneeIds`. */
  mineForUserId?: string;
  blockedOnly?: boolean;
};

/**
 * The ticket-list filter sheet's params, described once: the draft, apply, clear, chips and
 * saved-view restore all derive from this. A toggle is one value of a URL param, so a toggle
 * and a field on the same param (mine/assignee, bugs/type) share one draft value.
 */
export const TICKET_SHEET_TOGGLES = [
  { id: "open", param: "open", value: "1", labelKey: "chipOpen" },
  { id: "mine", param: "assignee", value: "me", labelKey: "chipMine" },
  { id: "watching", param: "watching", value: "1", labelKey: "chipWatching" },
  { id: "blocked", param: "blocked", value: "1", labelKey: "chipBlocked" },
  { id: "high", param: "priorities", value: "high,highest", labelKey: "chipHigh" },
  { id: "bug", param: "type", value: "bug", labelKey: "chipBugs" },
] as const;

/** Params with their own field in the sheet (in sheet order), so the sheet owns every value of them. */
const TICKET_SHEET_FIELDS = [
  "assignee",
  "status",
  "type",
  "priorities",
  "sprint",
  "label",
  "release",
  "component",
  "dueFrom",
  "dueTo",
] as const;

/** Filters with no field: reachable by URL or saved view only, but still chips. Custom fields (`cf_<id>`) join them. */
const TICKET_URL_PARAMS = ["category", "parent", "dueBefore", "due"];

const TICKET_SHEET_PARAMS: string[] = [...new Set([...TICKET_SHEET_TOGGLES.map((toggle) => toggle.param), ...TICKET_SHEET_FIELDS])];

type ParamValue = { param: string; value: string };

/** The param and value a chip id stands for: a toggle id, or `param:value`. */
export function chipTarget(chip: string): ParamValue | undefined {
  const toggle = TICKET_SHEET_TOGGLES.find((item) => item.id === chip);
  if (toggle) return toggle;
  const colon = chip.indexOf(":");
  if (colon < 0) return undefined;
  const param = chip.slice(0, colon);
  const known = TICKET_SHEET_PARAMS.includes(param) || TICKET_URL_PARAMS.includes(param) || param.startsWith("cf_");
  return known ? { param, value: chip.slice(colon + 1) } : undefined;
}

/** Whether the values already hold the chip's value. "High" is on for any priority list that includes it. */
function holds(values: Record<string, string>, { param, value }: ParamValue): boolean {
  if (param === "priorities" && value === "high,highest") return values.priorities?.split(",").includes("high") ?? false;
  if (param === "label") return values.label?.split(",").includes(value) ?? false;
  return values[param] === value;
}

/** Maps a filter chip id to its URL param(s); the server executes the params. */
export function chipParams(params: Record<string, string>, chip: string, on: boolean): Record<string, string> {
  const next = { ...params };
  const target = chipTarget(chip);
  if (!target || holds(next, target) === on) return next;
  const { param, value } = target;
  if (param === "label") {
    const ids = (next.label?.split(",") ?? []).filter((id) => id && id !== value);
    if (on) ids.push(value);
    if (ids.length > 0) next.label = ids.join(",");
    else delete next.label;
  } else if (on) next[param] = value;
  else delete next[param];
  return next;
}

/** Builds the param set for restoring a saved filter's chips (tickets list + dashboard links). */
export function chipsToParams(chips: string[]): Record<string, string> {
  return chips.reduce<Record<string, string>>((acc, chip) => chipParams(acc, chip, true), {});
}

/** One chip id per applied filter. A value a toggle stands for is that toggle's chip, not a second one. */
export function activeChipsFromParams(params: Record<string, string>): string[] {
  const toggles = TICKET_SHEET_TOGGLES.filter((toggle) => holds(params, toggle));
  const custom = Object.keys(params).filter((param) => param.startsWith("cf_"));
  return [
    ...toggles.map((toggle) => toggle.id),
    ...[...TICKET_SHEET_FIELDS, ...TICKET_URL_PARAMS, ...custom].flatMap((param) => {
      const value = params[param];
      if (!value || toggles.some((toggle) => toggle.param === param)) return [];
      return param === "label"
        ? value
            .split(",")
            .filter(Boolean)
            .map((id) => `label:${id}`)
        : [`${param}:${value}`];
    }),
  ];
}

/** The sheet's draft: the applied values of the params it edits. */
export function ticketSheetDraft(params: Record<string, string>): Record<string, string> {
  return Object.fromEntries(TICKET_SHEET_PARAMS.flatMap((param) => (params[param] ? [[param, params[param]]] : [])));
}

export function isTicketToggleOn(draft: Record<string, string>, id: (typeof TICKET_SHEET_TOGGLES)[number]["id"]): boolean {
  const target = chipTarget(id);
  return target !== undefined && holds(draft, target);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids from the URL go to SQL, so anything else is ignored. */
export function isFilterId(value: string): boolean {
  return UUID_RE.test(value);
}

/** A real `YYYY-MM-DD` calendar date. */
export function isFilterDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

export function matchesClientFilters(ticket: ClientTicketLike, model: ClientFilterModel): boolean {
  const text = (model.text ?? "").trim().toLowerCase();
  if (text && !`${ticket.key} ${ticket.title} ${ticket.labels.join(" ")}`.toLowerCase().includes(text)) return false;
  const assignees = [...(model.assigneeIds ?? []), ...(model.mineForUserId ? [model.mineForUserId] : [])];
  if (assignees.length > 0 && !(ticket.assigneeId && assignees.includes(ticket.assigneeId))) return false;
  if (model.labels?.length && !model.labels.some((label) => ticket.labels.includes(label))) return false;
  if (model.typeKeys?.length && !model.typeKeys.includes(ticket.type)) return false;
  if (model.epicTitles?.length && !(ticket.epicTitle && model.epicTitles.includes(ticket.epicTitle))) return false;
  if (model.blockedOnly && !ticket.blocked) return false;
  return true;
}

/**
 * Applies a filter-sheet draft to a param record. Search, sort, group, custom fields and a
 * saved view's other filters survive. A toggle-only param is removed only when it held the
 * toggle's value, so `priorities=low` is kept.
 */
export function applyTicketSheetParams(params: Record<string, string>, draft: Record<string, string>): Record<string, string> {
  const next = { ...params };
  for (const param of TICKET_SHEET_PARAMS) {
    if (draft[param]) next[param] = draft[param];
    else if (
      TICKET_SHEET_FIELDS.some((field) => field === param) ||
      TICKET_SHEET_TOGGLES.some((toggle) => toggle.param === param && holds(params, toggle))
    )
      delete next[param];
  }
  return next;
}

/** Removes every filter that has a chip, URL-only ones included; search, sort, group and view stay. */
export function clearTicketFilterParams(params: Record<string, string>): Record<string, string> {
  const filtered = new Set(activeChipsFromParams(params).map((chip) => chipTarget(chip)?.param));
  return Object.fromEntries(Object.entries(params).filter(([param]) => !filtered.has(param)));
}
