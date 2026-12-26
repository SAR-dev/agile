import { and, asc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { tickets as I, ticketEvents as IE } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import type { Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import type { StatusCategory } from "@/lib/workspaces/statuses";

export type FlowPoint = { day: string; todo: number; doing: number; done: number };

export type FlowEvent = { at: string; fromCategory?: StatusCategory; toCategory?: StatusCategory };

export type FlowTicket = {
  createdAt: string;
  currentCategory: StatusCategory;
  events: FlowEvent[];
};

const LEGACY_CATEGORY: Record<string, StatusCategory> = {
  todo: "todo",
  in_progress: "doing",
  done: "done",
};

function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

function categoryAt(ticket: FlowTicket, day: string): StatusCategory | null {
  if (dayOf(ticket.createdAt) > day) return null;
  // Category before the first recorded change: that event's `from`, else today's.
  let category: StatusCategory = ticket.events[0]?.fromCategory ?? ticket.currentCategory;
  for (const event of ticket.events) {
    if (dayOf(event.at) > day) break;
    if (event.toCategory) category = event.toCategory;
  }
  return category;
}

/**
 * Tickets per status category at the end of each of the last `days` days,
 * derived from `status_changed` events (payloads carry from/to categories;
 * pre-Phase-1 rows fall back to the legacy key mapping). Pure: the loader
 * below only fetches rows.
 */
export function cumulativeFlow(tickets: FlowTicket[], days: number, todayIso: string): FlowPoint[] {
  const today = Date.parse(`${dayOf(todayIso)}T00:00:00Z`);
  const points: FlowPoint[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today - offset * 86_400_000);
    const day = date.toISOString().slice(0, 10);
    const point: FlowPoint = { day, todo: 0, doing: 0, done: 0 };
    for (const ticket of tickets) {
      const category = categoryAt(ticket, day);
      if (category) point[category] += 1;
    }
    points.push(point);
  }
  return points;
}

function eventFromPayload(payload: Record<string, unknown> | null, at: string): FlowEvent {
  return {
    at,
    fromCategory:
      (typeof payload?.fromCategory === "string" ? (payload.fromCategory as StatusCategory) : undefined) ??
      (typeof payload?.from === "string" ? LEGACY_CATEGORY[payload.from] : undefined),
    toCategory:
      (typeof payload?.toCategory === "string" ? (payload.toCategory as StatusCategory) : undefined) ??
      (typeof payload?.to === "string" ? LEGACY_CATEGORY[payload.to] : undefined),
  };
}

/**
 * Loads one project's tickets + status history and folds them into daily
 * category counts. Bounded by the reporting window: only in-window events
 * plus each ticket's latest pre-window event are read (that one event
 * carries the category the ticket entered the window with), instead of
 * the project's entire event history. The fold itself stays in JS over
 * at most `days` points.
 */
export async function getCumulativeFlow(ctx: Ctx, workspaceId: string, projectKey: string, days = 30): Promise<FlowPoint[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const windowStart = new Date(todayStart.getTime() - (days - 1) * 86_400_000);
  const windowEnd = new Date(todayStart.getTime() + 86_400_000);
  const [statusRows, ticketRows] = await Promise.all([
    db.select({ id: ST.id, category: ST.category }).from(ST).where(eq(ST.workspaceId, workspaceId)),
    db
      .select({ id: I.id, createdAt: I.createdAt, statusId: I.statusId })
      .from(I)
      .where(and(eq(I.projectId, project.id), isNull(I.deletedAt), lt(I.createdAt, windowEnd))),
  ]);
  const categoryByStatusId = new Map(statusRows.map((row) => [row.id, row.category]));
  const ids = ticketRows.map((row) => row.id);
  const eventsByTicket = new Map<string, FlowEvent[]>();
  if (ids.length > 0) {
    const inWindow = await db
      .select({ ticketId: IE.ticketId, payload: IE.payload, createdAt: IE.createdAt })
      .from(IE)
      .where(and(eq(IE.type, "status_changed"), inArray(IE.ticketId, ids), gte(IE.createdAt, windowStart)))
      .orderBy(asc(IE.createdAt), asc(IE.id));
    // Latest pre-window event per ticket (DISTINCT ON keeps the first row
    // per ticket under the ordering).
    const preWindow = await db.execute<{ ticket_id: string; payload: Record<string, unknown> | null; created_at: Date }>(
      sql`select distinct on (ticket_id) ticket_id, payload, created_at
          from ticket_events
          where type = 'status_changed' and ticket_id in (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`, `,
          )}) and created_at < ${windowStart}
          order by ticket_id, created_at desc, id desc`,
    );
    for (const row of preWindow.rows) {
      const list = eventsByTicket.get(row.ticket_id) ?? [];
      list.push(eventFromPayload(row.payload, new Date(row.created_at).toISOString()));
      eventsByTicket.set(row.ticket_id, list);
    }
    for (const row of inWindow) {
      const list = eventsByTicket.get(row.ticketId) ?? [];
      list.push(eventFromPayload(row.payload as Record<string, unknown>, row.createdAt.toISOString()));
      eventsByTicket.set(row.ticketId, list);
    }
    for (const list of eventsByTicket.values()) list.sort((a, b) => a.at.localeCompare(b.at));
  }
  const flowTickets: FlowTicket[] = ticketRows.map((row) => ({
    createdAt: row.createdAt.toISOString(),
    currentCategory: categoryByStatusId.get(row.statusId) ?? "todo",
    events: eventsByTicket.get(row.id) ?? [],
  }));
  return cumulativeFlow(flowTickets, days, new Date().toISOString());
}
