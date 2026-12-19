import { listIssuesPage } from "@/lib/issues/read-model";
import type { IssueFilters, IssueSummary } from "@/lib/issues/types";
import type { Ctx } from "@/lib/permissions/can";

/** Most dated issues one calendar window loads; past it the page says the window is truncated. */
export const CALENDAR_ISSUE_CAP = 500;

/**
 * Pages through `filters` up to `cap` rows. `listIssues` silently clamps `limit`
 * to 200, so the old `limit: 500` was really 200 with no signal; paging by cursor
 * makes the cap real and `truncated` lets the UI be honest about it.
 */
export async function collectCalendarIssues(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  filters: IssueFilters,
  cap = CALENDAR_ISSUE_CAP,
): Promise<{ items: IssueSummary[]; truncated: boolean }> {
  const items: IssueSummary[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await listIssuesPage(ctx, workspaceId, projectKey, {
      ...filters,
      sort: "created",
      limit: Math.min(100, cap - items.length),
      cursor,
    });
    items.push(...page.items);
    if (!page.nextCursor) return { items, truncated: false };
    if (items.length >= cap) return { items, truncated: true };
    cursor = page.nextCursor;
  }
}
