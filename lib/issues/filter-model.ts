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
