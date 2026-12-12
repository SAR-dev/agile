/**
 * Board/backlog view state ↔ URL params ↔ saved-view chips (A9). The saved
 * filter store persists `{ chips, query }`; board filter selections ride as
 * `key:value` chips alongside the search text, which A10 will supersede with
 * the full serialized view shape. Chip values are capped at the store's
 * 64-char limit (long epic titles truncate lossily until A10).
 */

export type BoardScope = "active" | "backlog" | "all";

export type BoardViewState = {
  scope: BoardScope;
  q: string;
  assigneeId: string;
  label: string;
  type: string;
  epic: string;
  mine: boolean;
  blocked: boolean;
  groupBy: string;
};

export const DEFAULT_BOARD_VIEW_STATE: BoardViewState = {
  scope: "all",
  q: "",
  assigneeId: "",
  label: "",
  type: "",
  epic: "",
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

/** URL params for a view state (empty/default values omitted). */
export function boardViewParams(state: BoardViewState): Record<string, string> {
  const params: Record<string, string> = {};
  if (state.scope !== "all") params.scope = state.scope;
  if (state.q.trim()) params.q = state.q.trim();
  if (state.assigneeId) params.assignee = state.assigneeId;
  if (state.label) params.label = state.label;
  if (state.type) params.type = state.type;
  if (state.epic) params.epic = state.epic;
  if (state.mine) params.mine = "1";
  if (state.blocked) params.blocked = "1";
  if (state.groupBy !== "none") params.group = state.groupBy;
  return params;
}

/** Parses URL params into a view state (defaults: active scope when a sprint is active). */
export function parseBoardViewParams(params: Record<string, string | null | undefined>, hasActiveSprint: boolean): BoardViewState {
  return {
    scope: parseBoardScope(params.scope, hasActiveSprint),
    q: params.q ?? "",
    assigneeId: params.assignee ?? "",
    label: params.label ?? "",
    type: params.type ?? "",
    epic: params.epic ?? "",
    mine: params.mine === "1",
    blocked: params.blocked === "1",
    groupBy: params.group === "assignee" || params.group === "epic" ? params.group : "none",
  };
}

const chip = (value: string) => value.slice(0, 64);

/** Encodes the non-text view selections as saved-filter chips. */
export function encodeSavedViewChips(state: BoardViewState): string[] {
  const chips: string[] = [];
  if (state.scope !== "all") chips.push(`scope:${state.scope}`);
  if (state.assigneeId) chips.push(chip(`assignee:${state.assigneeId}`));
  if (state.label) chips.push(chip(`label:${state.label}`));
  if (state.type) chips.push(chip(`type:${state.type}`));
  if (state.epic) chips.push(chip(`epic:${state.epic}`));
  if (state.mine) chips.push("mine");
  if (state.blocked) chips.push("blocked");
  if (state.groupBy !== "none") chips.push(`group:${state.groupBy}`);
  return chips;
}

/** Decodes saved-filter chips back into a partial view state. */
export function decodeSavedViewChips(chips: readonly string[]): Partial<BoardViewState> {
  const state: Partial<BoardViewState> = {};
  for (const token of chips) {
    if (token === "mine") state.mine = true;
    else if (token === "blocked") state.blocked = true;
    else if (token.startsWith("scope:")) {
      const scope = token.slice("scope:".length);
      if (scope === "backlog" || scope === "active" || scope === "all") state.scope = scope;
    } else if (token.startsWith("assignee:")) state.assigneeId = token.slice("assignee:".length);
    else if (token.startsWith("label:")) state.label = token.slice("label:".length);
    else if (token.startsWith("type:")) state.type = token.slice("type:".length);
    else if (token.startsWith("epic:")) state.epic = token.slice("epic:".length);
    else if (token.startsWith("group:")) state.groupBy = token.slice("group:".length);
  }
  return state;
}
