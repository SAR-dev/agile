export type ActiveSprintView = {
  id: string;
  name: string;
  goal: string | null;
  /** ISO date strings from the `date` columns (`YYYY-MM-DD`), or null when unset. */
  startDate: string | null;
  endDate: string | null;
  incompleteCount: number;
  totalPoints: number;
  completedPoints: number;
};

export type ActiveSprintCard = {
  projectId: string;
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  /** Whole days until the end date; null when the sprint has no end date. */
  daysLeft: number | null;
  pointsCommitted: number;
  pointsCompleted: number;
};

export type SprintStats = {
  id: string;
  name: string;
  goal: string | null;
  startDate: string | null;
  endDate: string | null;
  state: "planned" | "active" | "completed";
  ticketCount: number;
  openCount: number;
  pointsCommitted: number;
  pointsCompleted: number;
};

export type SprintInput = {
  name: string;
  goal?: string | null;
  /** `YYYY-MM-DD`, or null to leave the date unset. */
  startDate?: string | null;
  endDate?: string | null;
};

export type CompleteSprintInput = {
  /** Where unfinished tickets go when the sprint closes. */
  destination: "backlog" | "next_sprint" | "new_sprint";
  /** Required for `next_sprint`. */
  nextSprintId?: string;
  /** Required for `new_sprint`. */
  newSprintName?: string;
};

export type CompleteSprintResult = {
  sprintId: string;
  /** Tickets that were already done and stay in this sprint's history. */
  completed: number;
  /** Unfinished tickets that were moved. */
  moved: number;
  /** The sprint the unfinished tickets now belong to, when there is one. */
  targetSprintId: string | null;
};

export type BurndownPoint = { day: string; ideal: number; actual: number | null };
