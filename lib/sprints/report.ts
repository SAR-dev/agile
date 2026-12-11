import type { Ctx } from "@/lib/permissions/can";
import { loadSprintScope, type SprintScopeEntry, scopeWeight } from "./scope";

export type SprintScopeChangeEntry = {
  issueId: string;
  change: "added" | "removed";
  points: number | null;
  at: Date;
};

export type SprintReportData = {
  hasHistory: boolean;
  /** Some scope entries predate `sprint_issue_history`: figures show what history exists, never estimates. */
  partialHistory: boolean;
  committedPoints: number;
  completedPoints: number;
  completedIssues: number;
  notCompletedIssues: number;
  carriedOver: number;
  /** Distinct issues in the sprint's scope (ever belonged), for honest windows. */
  scopeSize: number;
  completedEntries: SprintScopeEntry[];
  remainingEntries: SprintScopeEntry[];
  /** Issues that left the sprint mid-flight (removedAt set, no outcome); shown only via scope changes. */
  removedEntries: SprintScopeEntry[];
  scopeChanges: SprintScopeChangeEntry[];
};

/** Left the sprint mid-flight: removedAt stamped, outcome still null (completion writes outcomes for everyone still in). */
function isRemovedMidSprint(entry: SprintScopeEntry): boolean {
  return entry.removedAt !== null && entry.outcome === null;
}

function isCompleted(entry: SprintScopeEntry): boolean {
  if (entry.outcome === "completed") return true;
  return !isRemovedMidSprint(entry) && entry.outcome === null && entry.category === "done";
}

/**
 * Sprint report figures from `sprint_issue_history` (A1): committed scope is
 * every issue that ever belonged to the sprint, weighted by its estimate
 * snapshot; completions follow history outcomes (category fallback while the
 * sprint is still running). Issues that completed and later left the sprint
 * still count — the old current-`sprintId` query lost them. Sprints that
 * predate history simply have no rows: `hasHistory` is false and the report
 * shows current membership only, marked partial_history by the caller.
 */
export async function sprintReportData(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<SprintReportData> {
  const { sprint, entries, hasHistory } = await loadSprintScope(ctx, workspaceId, projectKey, sprintId);

  const boundary = sprint.startedAt ?? (sprint.startDate ? new Date(`${sprint.startDate}T00:00:00Z`) : sprint.createdAt);

  const completed = entries.filter(isCompleted);
  const removed = entries.filter(isRemovedMidSprint);
  const remaining = entries.filter((entry) => !isCompleted(entry) && !isRemovedMidSprint(entry));
  const carried = entries.filter((entry) => entry.outcome === "incomplete_to_backlog" || entry.outcome === "incomplete_to_sprint");

  const completedPoints = completed.reduce((sum, entry) => {
    const atEnd = entry.outcome === "completed" && entry.estimateAtEnd !== null ? Number(entry.estimateAtEnd) : null;
    return sum + (atEnd ?? scopeWeight(entry));
  }, 0);

  const scopeChanges: SprintScopeChangeEntry[] = [];
  for (const entry of entries) {
    if (entry.addedAt && entry.addedAt > boundary) {
      scopeChanges.push({
        issueId: entry.issueId,
        change: "added",
        points:
          entry.snapshot !== undefined && entry.snapshot !== null
            ? Number(entry.snapshot)
            : entry.estimate === null
              ? null
              : Number(entry.estimate),
        at: entry.addedAt,
      });
    }
    if (isRemovedMidSprint(entry) && entry.removedAt) {
      const raw = entry.estimateAtEnd ?? entry.snapshot ?? entry.estimate;
      scopeChanges.push({
        issueId: entry.issueId,
        change: "removed",
        points: raw === null || raw === undefined ? null : Number(raw),
        at: entry.removedAt,
      });
    }
  }
  scopeChanges.sort((a, b) => a.at.getTime() - b.at.getTime());

  return {
    hasHistory,
    partialHistory: entries.length > 0 && (!hasHistory || entries.some((entry) => entry.addedAt === null)),
    committedPoints: entries.reduce((sum, entry) => sum + scopeWeight(entry), 0),
    completedPoints,
    completedIssues: completed.length,
    notCompletedIssues: remaining.length,
    carriedOver: carried.length,
    scopeSize: entries.length,
    completedEntries: completed,
    remainingEntries: remaining,
    removedEntries: removed,
    scopeChanges,
  };
}
