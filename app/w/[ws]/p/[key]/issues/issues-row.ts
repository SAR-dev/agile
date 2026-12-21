import type { IssueSort } from "@/lib/issues/pagination";
import type { IssueSummary } from "@/lib/issues/types";

/** One row of the issue list, as the server renders it for the table. */
export type IssueRow = {
  id: string;
  key: string;
  projectKey: string;
  number: number;
  title: string;
  type: IssueSummary["type"];
  typeName: IssueSummary["typeName"];
  typeColor: IssueSummary["typeColor"];
  typeParentRule: IssueSummary["typeParentRule"];
  status: IssueSummary["status"];
  statusName: IssueSummary["statusName"];
  category: IssueSummary["category"];
  priority: IssueSummary["priority"];
  assignee: { id: string; name: string; avatarUrl?: string | null } | null;
  reporter: { id: string; name: string };
  points: number | null;
  labels: { id: string; name: string; color?: string }[];
  epicTitle: string | null;
  sprintName: string | null;
  releaseId: string | null;
  releaseName: string | null;
  componentId: string | null;
  componentName: string | null;
  updatedAt: string;
  dueDate: string | null;
  childDone: number;
  childTotal: number;
  checklistDone: number;
  checklistTotal: number;
  blocked: boolean;
};

/** Columns the list can show; the toolbar's Columns menu toggles them. */
export const COLUMNS = [
  "Key",
  "Title",
  "Type",
  "Status",
  "Priority",
  "Assignee",
  "Sprint",
  "Release",
  "Component",
  "Points",
  "Labels",
  "Checklist",
  "Updated",
];

/** FilterBar sort labels <-> server sort keys (A2b). */
export const SORT_LABELS: Record<IssueSort, string> = {
  updated: "Updated",
  created: "Created",
  "created-asc": "Created",
  due: "Due date",
  priority: "Priority",
  rank: "Updated",
};
export const SORT_KEYS: Record<string, IssueSort> = {
  Updated: "updated",
  Created: "created",
  "Due date": "due",
  Priority: "priority",
};
