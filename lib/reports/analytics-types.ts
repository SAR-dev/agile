import type { StatusCategory } from "@/lib/workspaces/statuses";

export type AnalyticsFilters = {
  /** Workspace slug for ticket links (`/w/<slug>/tickets/...`). */
  workspaceSlug: string;
  /** Restrict to one project key (visibility still applies). */
  projectKey?: string | null;
  /** Restrict to one ticket-type key. */
  typeKey?: string | null;
  /** Restrict to one assignee (user id). */
  assigneeId?: string | null;
  /** Reporting window start (inclusive). */
  from: Date;
  /** Reporting window end (exclusive). */
  to: Date;
  /** Aging highlight threshold in days. */
  agingDays?: number;
};

export type TicketRef = { key: string; projectKey: string; number: number; title: string; href: string };

export type AgingGroup = {
  statusKey: string;
  statusName: string;
  category: StatusCategory;
  items: (TicketRef & {
    assignee: { id: string; name: string; avatarUrl?: string | null } | null;
    /** Days since work first started (or creation) — the sort order. */
    ageDays: number;
    /** Days in the current status-category run; a reopen restarts it. */
    currentDays: number;
    /** Highlighted on `currentDays` past the threshold, not the historical age. */
    stale: boolean;
  })[];
};

export type CycleLeadStats = {
  count: number;
  doneWithoutDoing: number;
  /** Finished tickets with no done-entry event whose completion came from resolved_at/updated_at. */
  partialHistory: number;
  cycleMedian: number | null;
  cycleP85: number | null;
  leadMedian: number | null;
  leadP85: number | null;
  points: { key: string; leadDays: number; cycleDays: number }[];
};

export type ThroughputPoint = { week: string; total: number; byType: Record<string, number> };
export type CreatedResolvedPoint = { week: string; created: number; resolved: number; open: number };

export type TimeInStatusRow = {
  statusKey: string;
  statusName: string;
  category: StatusCategory;
  totalDays: number;
  medianDays: number | null;
  tickets: number;
  archived?: boolean;
};

export type LongestWait = TicketRef & { statusName: string; days: number; assigneeName: string | null };

export type WorkloadRow = {
  userId: string | null;
  name: string;
  avatarUrl?: string | null;
  open: number;
  points: number;
  overdue: number;
  dueSoon: number;
};

export type SprintCommitmentRow = {
  sprintId: string;
  projectKey: string;
  sprintName: string;
  state: "active" | "completed";
  planned: number;
  added: number;
  removed: number;
  completed: number;
  carriedOver: number;
  plannedPoints: number;
  completedPoints: number;
};

export type EstimateRow = TicketRef & { typeName: string; estimate: number | null; loggedHours: number };

export type EstimateVariance = {
  rows: EstimateRow[];
  byType: {
    typeKey: string;
    typeName: string;
    tickets: number;
    withBoth: number;
    avgEstimate: number | null;
    avgLoggedHours: number | null;
  }[];
  missingEstimate: EstimateRow[];
  missingLog: EstimateRow[];
};

export type AnalyticsData = {
  filters: { from: string; to: string; agingDays: number; totalTickets: number; truncated: boolean };
  aging: AgingGroup[];
  cycleLead: CycleLeadStats;
  throughput: { types: { key: string; name: string }[]; points: ThroughputPoint[] };
  createdResolved: CreatedResolvedPoint[];
  timeInStatus: TimeInStatusRow[];
  longestWaits: LongestWait[];
  workload: WorkloadRow[];
  sprintCommitment: SprintCommitmentRow[];
  estimateVariance: EstimateVariance;
  /** Filter options for the report filter bar. */
  options: {
    projects: { key: string; name: string }[];
    types: { key: string; name: string }[];
    people: { id: string; name: string }[];
  };
};
