import type { Ctx } from "@/lib/permissions/can";
import type { StatusCategory } from "@/lib/workspaces/statuses";
import type { AnalyticsFilters, IssueRef } from "./analytics-types";
import type { Segment } from "./timeline";

/** One issue row the reports fold over (the columns every section reads). */
export type IssueRow = {
  id: string;
  number: number;
  title: string;
  projectId: string;
  statusId: string;
  typeId: string;
  assigneeId: string | null;
  estimate: string | null;
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Start of the current done stint; null when not done. Used only when history is missing. */
  resolvedAt: Date | null;
};

export type StatusRow = { id: string; key: string; name: string; category: StatusCategory; rank: string | null; archivedAt: Date | null };
export type TypeRow = { id: string; key: string; name: string; archivedAt: Date | null };
export type ProjectRow = { id: string; key: string; name: string };
export type PersonRow = { id: string; name: string; avatarKey: string | null };
export type AnalyticsPerson = { id: string; name: string; avatarUrl?: string | null };

/**
 * Everything the section folds share: the loaded rows, the derived status
 * timelines and a few small lookups. Built once by `getAnalytics`, then each
 * section in its own module reads from it, so no section re-queries the
 * workspace and the definitions cannot drift between reports.
 */
export type AnalyticsInputs = {
  ctx: Ctx;
  filters: AnalyticsFilters;
  now: Date;
  agingDays: number;
  issues: IssueRow[];
  /** Issues not currently in a done-category status. */
  openIssues: IssueRow[];
  statusRows: StatusRow[];
  statusById: Map<string, StatusRow>;
  typeRows: TypeRow[];
  typeById: Map<string, TypeRow>;
  projectKeyById: Map<string, string>;
  /** Projects the caller may see (the sprint commitment query is scoped to them). */
  canView: ProjectRow[];
  timelines: Map<string, Segment[]>;
  /** First done instant per issue, with whether it came from a real event. */
  doneAtByIssue: Map<string, { at: Date; fromHistory: boolean }>;
  refOf: (row: IssueRow) => IssueRef;
  personOf: (userId: string | null) => AnalyticsPerson | null;
  firstDoingAt: (row: IssueRow) => Date | null;
  currentCategory: (row: IssueRow) => StatusCategory;
};
