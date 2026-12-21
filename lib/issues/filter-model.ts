/**
 * The client-side twin of the server filter model in `read-model.ts`: the board
 * filters its already-loaded sprint issues in the browser, so it shares this
 * predicate instead of growing its own copy of the semantics. Server lists
 * execute the id-based `IssueFilters` model in SQL; the JQL-lite parser
 * (`lib/search/query.ts`) produces the name-based model that the search
 * service resolves to ids before execution.
 */

export type ClientIssueLike = {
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
  assigneeId?: string;
  label?: string;
  typeKey?: string;
  epicTitle?: string;
  mineForUserId?: string;
  blockedOnly?: boolean;
};

/** Maps a filter chip id to its URL param(s); the server executes the params. */
export function chipParams(params: Record<string, string>, chip: string, on: boolean): Record<string, string> {
  const next = { ...params };
  const set = (key: string, value: string) => {
    if (on) next[key] = value;
    else delete next[key];
  };
  if (chip === "open") set("open", "1");
  else if (chip === "mine") {
    if (on) next.assignee = "me";
    else if (next.assignee === "me") delete next.assignee;
  } else if (chip === "blocked") set("blocked", "1");
  else if (chip === "watching") set("watching", "1");
  else if (chip === "high") set("priorities", "high,highest");
  else if (chip === "bug") {
    if (on) next.type = "bug";
    else if (next.type === "bug") delete next.type;
  } else if (chip.startsWith("release:")) {
    const id = chip.slice("release:".length);
    if (on) next.release = id;
    else if (next.release === id) delete next.release;
  } else if (chip.startsWith("component:")) {
    const id = chip.slice("component:".length);
    if (on) next.component = id;
    else if (next.component === id) delete next.component;
  }
  return next;
}

/** Builds the param set for restoring a saved filter's chips (issues list + dashboard links). */
export function chipsToParams(chips: string[]): Record<string, string> {
  return chips.reduce<Record<string, string>>((acc, chip) => chipParams(acc, chip, true), {});
}

export function activeChipsFromParams(params: Record<string, string>): string[] {
  return [
    ...(params.open === "1" ? ["open"] : []),
    ...(params.assignee === "me" ? ["mine"] : []),
    ...(params.blocked === "1" ? ["blocked"] : []),
    ...(params.watching === "1" ? ["watching"] : []),
    ...(params.priorities?.includes("high") ? ["high"] : []),
    ...(params.type === "bug" ? ["bug"] : []),
    ...(params.release ? [`release:${params.release}`] : []),
    ...(params.component ? [`component:${params.component}`] : []),
  ];
}

export function matchesClientFilters(issue: ClientIssueLike, model: ClientFilterModel): boolean {
  const text = (model.text ?? "").trim().toLowerCase();
  if (text && !`${issue.key} ${issue.title} ${issue.labels.join(" ")}`.toLowerCase().includes(text)) return false;
  if (model.assigneeId && issue.assigneeId !== model.assigneeId) return false;
  if (model.label && !issue.labels.includes(model.label)) return false;
  if (model.typeKey && issue.type !== model.typeKey) return false;
  if (model.epicTitle && issue.epicTitle !== model.epicTitle) return false;
  if (model.mineForUserId && issue.assigneeId !== model.mineForUserId) return false;
  if (model.blockedOnly && !issue.blocked) return false;
  return true;
}

/** The issue-list filter sheet's chips: the ones the toolbar has always offered (step 6). */
export const ISSUE_SHEET_CHIPS = ["open", "mine", "watching", "blocked", "high", "bug"] as const;

/**
 * Applies a filter-sheet draft to a param record: only the chips the sheet owns change, so
 * search, sort, group, custom fields and a saved view's other filters survive.
 */
export function applyIssueSheetParams(params: Record<string, string>, draft: Record<string, string>): Record<string, string> {
  let next = { ...params };
  for (const chip of ISSUE_SHEET_CHIPS) next = chipParams(next, chip, draft[chip] === "1");
  if (next.release && next.release !== draft.release) next = chipParams(next, `release:${next.release}`, false);
  if (draft.release) next = chipParams(next, `release:${draft.release}`, true);
  if (next.component && next.component !== draft.component) next = chipParams(next, `component:${next.component}`, false);
  if (draft.component) next = chipParams(next, `component:${draft.component}`, true);
  return next;
}

/** Clears the chips the sheet owns; search, sort, group and view stay. */
export function clearIssueSheetParams(params: Record<string, string>): Record<string, string> {
  let next = { ...params };
  for (const chip of ISSUE_SHEET_CHIPS) next = chipParams(next, chip, false);
  if (next.release) next = chipParams(next, `release:${next.release}`, false);
  if (next.component) next = chipParams(next, `component:${next.component}`, false);
  return next;
}
