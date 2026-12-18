/**
 * The view lists behind Home and Reports (section 7). Both pages show one view
 * at a time, chosen with `?view=`, so every view is linkable and back/forward
 * works; the sidebars render these same lists.
 */

export const HOME_VIEWS = ["assigned", "watching", "mentions", "sprints", "recent", "starred", "activity", "saved"] as const;
export type HomeView = (typeof HOME_VIEWS)[number];
export const DEFAULT_HOME_VIEW: HomeView = "assigned";

export function homeViewFromParam(value: string | null | undefined): HomeView {
  return HOME_VIEWS.find((view) => view === value) ?? DEFAULT_HOME_VIEW;
}

/** Counts for the Home view list; the mentions entry uses a red dot instead of a number. */
export type HomeViewCounts = Partial<Record<HomeView, number>> & { mentionsUnread?: boolean };

export const REPORT_GROUPS = ["flow", "team", "planning"] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

export const REPORT_VIEWS = [
  { id: "aging", group: "flow" },
  { id: "cycle", group: "flow" },
  { id: "time-in-status", group: "flow" },
  { id: "created-resolved", group: "flow" },
  { id: "throughput", group: "flow" },
  { id: "workload", group: "team" },
  { id: "sprint-commitment", group: "plan" },
  { id: "estimate-accuracy", group: "plan" },
] as const;

export type ReportView = (typeof REPORT_VIEWS)[number]["id"];
export const DEFAULT_REPORT_VIEW: ReportView = "aging";

export function reportViewFromParam(value: string | null | undefined): ReportView {
  return REPORT_VIEWS.find((view) => view.id === value)?.id ?? DEFAULT_REPORT_VIEW;
}
