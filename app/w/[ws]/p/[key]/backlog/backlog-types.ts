import type { StatusCategory } from "@/components/ui/lozenge";
import type { Priority } from "@/components/ui/ticket-meta";
import type { ParamRecord } from "@/lib/search-params";

export type TicketView = {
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
  assignee: { id: string; name: string } | null;
  points: number;
  labels: string[];
  sprintId: string | null;
  /** Fractional index; the list renders largest first. */
  rank: string | null;
  blocked: boolean;
  /** Save marker: a submitted move is refused if the ticket changed since. */
  updatedAt: string;
};

export type SprintView = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
  goal: string;
  state: "active" | "planned";
};

export type BacklogFilters = { q: string; assigneeId: string; label: string; type: string; epic: string; mine: boolean; blocked: boolean };

export type SavedView = { id: string; name: string; mine: boolean; params: ParamRecord };

export type BacklogProps = {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  sprints: SprintView[];
  tickets: TicketView[];
  /** Server totals per section id ("backlog" or sprint id) for honest counts (A2a). */
  sectionTotals?: Record<string, number>;
  workspaceSlug: string;
  initialSelectedKey: string | null;
  initialFilters: BacklogFilters;
  people: { id: string; name: string }[];
  labelOptions: { id: string; name: string }[];
  epicOptions: { value: string; label: string }[];
  savedViews: SavedView[];
};
