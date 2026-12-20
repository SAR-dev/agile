import type { StatusCategory } from "@/components/ui/lozenge";

export type TimelineCategory = "all" | StatusCategory;

/** Everything the project timeline keeps in the URL. Empty strings mean "not set". */
export type TimelineFilterState = {
  category: TimelineCategory;
  overdue: boolean;
  assignee: string;
  type: string;
  sprint: string;
};

export const TIMELINE_CATEGORIES: readonly TimelineCategory[] = ["all", "todo", "doing", "done"];

/** `basePath` plus only the filters that differ from the defaults, so the clean URL stays clean. */
export function timelineHref(basePath: string, state: TimelineFilterState): string {
  const params = new URLSearchParams();
  if (state.category !== "all") params.set("category", state.category);
  if (state.overdue) params.set("overdue", "1");
  if (state.assignee) params.set("assignee", state.assignee);
  if (state.type) params.set("type", state.type);
  if (state.sprint) params.set("sprint", state.sprint);
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function hasTimelineFilters(state: TimelineFilterState): boolean {
  return state.category !== "all" || state.overdue || Boolean(state.assignee || state.type || state.sprint);
}
