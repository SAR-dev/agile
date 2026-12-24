import type { RoadmapTicket } from "@/lib/roadmap/read-model";
import type { GanttRow } from "./gantt-model";

export const UNASSIGNED = "none";
const LIST_KEYS = ["epic", "type", "status", "assignee"] as const;

export type RoadmapFilters = { q: string; epic: string[]; type: string[]; status: string[]; assignee: string[] };

export function parseRoadmapFilters(params: URLSearchParams): RoadmapFilters {
  const list = (key: string) => (params.get(key) ?? "").split(",").filter(Boolean);
  return { q: params.get("q") ?? "", epic: list("epic"), type: list("type"), status: list("status"), assignee: list("assignee") };
}

/** Write the filters into `params`, leaving unrelated ones (such as `selected`) alone. */
export function writeRoadmapFilters(params: URLSearchParams, filters: RoadmapFilters): URLSearchParams {
  const next = new URLSearchParams(params);
  if (filters.q) next.set("q", filters.q);
  else next.delete("q");
  for (const key of LIST_KEYS) {
    if (filters[key].length > 0) next.set(key, filters[key].join(","));
    else next.delete(key);
  }
  return next;
}

export function hasRoadmapFilters(filters: RoadmapFilters): boolean {
  return filters.q.trim() !== "" || LIST_KEYS.some((key) => filters[key].length > 0);
}

/** Rows that match, plus every row above a match so it keeps its place in the tree. */
export function filterRows(rows: GanttRow[], tickets: ReadonlyMap<string, RoadmapTicket>, filters: RoadmapFilters): GanttRow[] {
  if (!hasRoadmapFilters(filters)) return rows;
  const q = filters.q.trim().toLowerCase();
  const allows = (selected: string[], value: string) => selected.length === 0 || selected.includes(value);
  const keep = new Set<string>();
  for (const row of rows) {
    const ticket = tickets.get(row.id);
    if (!ticket) continue;
    const match =
      (!q || `${ticket.key} ${ticket.title}`.toLowerCase().includes(q)) &&
      (filters.epic.length === 0 || [row.id, ...row.ancestors].some((id) => filters.epic.includes(id))) &&
      allows(filters.type, ticket.typeKey) &&
      allows(filters.status, ticket.status) &&
      allows(filters.assignee, ticket.assignee?.id ?? UNASSIGNED);
    if (match) for (const id of [row.id, ...row.ancestors]) keep.add(id);
  }
  return rows.filter((row) => keep.has(row.id));
}

export type CreatableType = { key: string; name: string; parentRule: string };

/** Types that may be created under a parent with `parentRule`; `null` means a new epic. */
export function creatableTypes(parentRule: string | null, types: CreatableType[]): CreatableType[] {
  if (parentRule === null) return types.filter((type) => type.parentRule === "none");
  const preferred = parentRule === "none" ? "epic_child" : parentRule === "epic_child" ? "subtask" : null;
  return [...types.filter((type) => type.parentRule === preferred), ...types.filter((type) => type.parentRule === "any")];
}
