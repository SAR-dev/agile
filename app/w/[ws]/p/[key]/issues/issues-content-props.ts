import type { BulkFieldOption } from "@/components/issues/bulk-selection-bar";
import type { StoredFilter } from "@/components/issues/filter-bar";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "@/components/issues/pickers/types";
import type { IssueSort } from "@/lib/issues/pagination";
import type { FilterSources } from "./issue-filter-chips";
import type { IssueRow } from "./issues-row";

/** What the server page hands the issue list: identity, rows and every option list. */
export type IssuesContentProps = {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  initialSavedFilters: StoredFilter[];
  statuses: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  rows: IssueRow[];
  /** Server-side total matching the active filters (A2a honest counts). */
  totalIssues?: number;
  /** Cursor for the next server page, or null at the end (A2b). */
  initialNextCursor?: string | null;
  /** Active server-side sort (A2b). */
  initialSort?: IssueSort;
  workspaceSlug: string;
  /** Names for the filter sheet and chips, archived values included. */
  filterSources: FilterSources;
  initialSelectedKey: string | null;
  people: IssuePerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  releases: { id: string; name: string }[];
  components: { id: string; name: string }[];
  /** Project custom fields offered by bulk custom updates (A5). */
  fields?: BulkFieldOption[];
  /** Active server-side filter params (everything except `selected`). */
  filterParams: Record<string, string>;
  queryText: string;
  parentOptions: ParentOption[];
};
