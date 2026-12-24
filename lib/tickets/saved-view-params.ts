/**
 * Board/backlog view state ↔ URL params ↔ saved-view chips (A9). The saved
 * filter store persists `{ chips, query }`; board filter selections ride as
 * `key:value` chips alongside the search text, which A10 will supersede with
 * the full serialized view shape. Chip values are capped at the store's
 * 64-char limit (long epic titles truncate lossily until A10).
 */

import { type ParamRecord, paramValues } from "@/lib/search-params";
import { isFilterId } from "./filter-model";

/** Most values one filter keeps, from the URL or a saved view. */
export const MAX_FILTER_VALUES = 200;

export type BoardScope = "active" | "backlog" | "all";

export type BoardViewState = {
  scope: BoardScope;
  q: string;
  assigneeIds: string[];
  labels: string[];
  types: string[];
  epics: string[];
  mine: boolean;
  blocked: boolean;
  groupBy: string;
};

export const DEFAULT_BOARD_VIEW_STATE: BoardViewState = {
  scope: "all",
  q: "",
  assigneeIds: [],
  labels: [],
  types: [],
  epics: [],
  mine: false,
  blocked: false,
  groupBy: "none",
};

export function parseBoardScope(value: string | null | undefined, _hasActiveSprint: boolean): BoardScope {
  if (value === "backlog" || value === "active") return value;
  // Default stays "all" (the historical board behaviour); active is opt-in
  // via the selector or an explicit scope=active link.
  return "all";
}

/** One value stays a plain string, so single-value links and saved views keep their old shape. */
function put(params: ParamRecord, name: string, values: string[]): void {
  const [first, ...rest] = values;
  if (first) params[name] = rest.length > 0 ? [first, ...rest] : first;
}

/** URL params for a view state (empty/default values omitted). */
export function boardViewParams(state: BoardViewState): ParamRecord {
  const params: ParamRecord = {};
  if (state.scope !== "all") params.scope = state.scope;
  if (state.q.trim()) params.q = state.q.trim();
  put(params, "assignee", state.assigneeIds);
  put(params, "label", state.labels);
  put(params, "type", state.types);
  put(params, "epic", state.epics);
  if (state.mine) params.mine = "1";
  if (state.blocked) params.blocked = "1";
  if (state.groupBy !== "none") params.group = state.groupBy;
  return params;
}

const unique = (value: string | string[] | null | undefined) => [...new Set(paramValues(value))].slice(0, MAX_FILTER_VALUES);

/** Parses URL params into a view state. Malformed assignee ids are ignored; `assignee=me` means My tickets. */
export function parseBoardViewParams(
  params: Record<string, string | string[] | null | undefined>,
  hasActiveSprint: boolean,
): BoardViewState {
  const one = (name: string) => paramValues(params[name])[0];
  const assignees = unique(params.assignee);
  const group = one("group");
  return {
    scope: parseBoardScope(one("scope"), hasActiveSprint),
    q: one("q") ?? "",
    assigneeIds: assignees.filter(isFilterId),
    labels: unique(params.label),
    types: unique(params.type),
    epics: unique(params.epic),
    mine: one("mine") === "1" || assignees.includes("me"),
    blocked: one("blocked") === "1",
    groupBy: group === "assignee" || group === "epic" ? group : "none",
  };
}

const chip = (value: string) => value.slice(0, 64);

/** Encodes the non-text view selections as saved-filter chips, one per selected value. */
export function encodeSavedViewChips(state: BoardViewState): string[] {
  const chips: string[] = [];
  if (state.scope !== "all") chips.push(`scope:${state.scope}`);
  for (const id of state.assigneeIds) chips.push(chip(`assignee:${id}`));
  for (const label of state.labels) chips.push(chip(`label:${label}`));
  for (const type of state.types) chips.push(chip(`type:${type}`));
  for (const epic of state.epics) chips.push(chip(`epic:${epic}`));
  if (state.mine) chips.push("mine");
  if (state.blocked) chips.push("blocked");
  if (state.groupBy !== "none") chips.push(`group:${state.groupBy}`);
  return chips;
}

/** Decodes saved-filter chips back into a partial view state. */
export function decodeSavedViewChips(chips: readonly string[]): Partial<BoardViewState> {
  const state: Partial<BoardViewState> = {};
  const add = (field: "assigneeIds" | "labels" | "types" | "epics", value: string) => {
    state[field] = [...(state[field] ?? []), value];
  };
  for (const token of chips) {
    if (token === "mine") state.mine = true;
    else if (token === "blocked") state.blocked = true;
    else if (token.startsWith("scope:")) {
      const scope = token.slice("scope:".length);
      if (scope === "backlog" || scope === "active" || scope === "all") state.scope = scope;
    } else if (token.startsWith("assignee:")) add("assigneeIds", token.slice("assignee:".length));
    else if (token.startsWith("label:")) add("labels", token.slice("label:".length));
    else if (token.startsWith("type:")) add("types", token.slice("type:".length));
    else if (token.startsWith("epic:")) add("epics", token.slice("epic:".length));
    else if (token.startsWith("group:")) state.groupBy = token.slice("group:".length);
  }
  return state;
}
