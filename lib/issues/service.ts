/**
 * Issue domain barrel. Implementation lives in `./read-model`, `./create`,
 * `./update`, `./links` and `./options`, with lookups in `./lookup` and
 * validation in `./validate`; this file preserves the original import path
 * (`@/lib/issues/service`) for existing callers.
 */
export { create } from "./create";
export { linkIssue, searchIssues, unlinkIssue } from "./links";
export { createIssueOptions } from "./options";
export { getByKey, listEvents, listIssues } from "./read-model";
export type { CreateIssueOptions, IssueDetail, IssueEvent, IssueFilters, IssueSummary, LinkableIssue, LinkRelation } from "./types";
export { addLabel, archive, removeLabel, setStatus, toggleWatcher, update } from "./update";
