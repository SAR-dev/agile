import type { Ctx } from "@/lib/permissions/can";
import { listTicketsPage } from "@/lib/tickets/read-model";
import type { TicketFilters, TicketSummary } from "@/lib/tickets/types";

/** Most dated tickets one calendar window loads; past it the page says the window is truncated. */
export const CALENDAR_TICKET_CAP = 500;

/**
 * Pages through `filters` up to `cap` rows. `listTickets` silently clamps `limit`
 * to 200, so the old `limit: 500` was really 200 with no signal; paging by cursor
 * makes the cap real and `truncated` lets the UI be honest about it.
 */
export async function collectCalendarTickets(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  filters: TicketFilters,
  cap = CALENDAR_TICKET_CAP,
): Promise<{ items: TicketSummary[]; truncated: boolean }> {
  const items: TicketSummary[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await listTicketsPage(ctx, workspaceId, projectKey, {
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
