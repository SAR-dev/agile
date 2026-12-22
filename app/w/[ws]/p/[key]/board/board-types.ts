import type { Priority } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import type { ParamRecord } from "@/lib/search-params";
import type { BoardFilters, BoardPerson } from "./board-toolbar-client";

export type IssueView = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeName: string;
  typeColor: string;
  typeParentRule: "none" | "epic_child" | "subtask" | "any";
  status: string;
  statusName: string;
  category: StatusCategory;
  priority: Priority;
  assignee: BoardPerson | null;
  points: number;
  labels: string[];
  epicTitle: string;
  blocked: boolean;
  /** Checklist rollup (B11) shown as the n/m chip on the card. */
  checklistDone: number;
  checklistTotal: number;
  /** Fractional index inside its column; persisted on drag so reorders survive a reload. */
  rank: string | null;
  /** Save marker: a submitted move is refused if the issue changed since. */
  updatedAt: string;
};

export type BoardContentProps = {
  workspaceId: string;
  workspaceSlug: string;
  projectId: string;
  projectKey: string;
  issues: IssueView[];
  statuses: { key: string; name: string; category: StatusCategory }[];
  people: BoardPerson[];
  labels: { id: string; name: string }[];
  issueTypes: { key: string; name: string }[];
  currentUserId: string;
  /** Server-side total matching the loaded window (A2a honest counts). */
  totalIssues?: number;
  initialSelectedKey: string | null;
  hasActiveSprint: boolean;
  initialFilters: BoardFilters;
  savedViews: { id: string; name: string; mine: boolean; params: ParamRecord }[];
};
