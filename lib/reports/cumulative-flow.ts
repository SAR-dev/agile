import { and, asc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { issues as I, issueEvents as IE } from "@/db/schema/issues";
import { statuses as ST } from "@/db/schema/workspaces";
import type { Ctx } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import type { StatusCategory } from "@/lib/workspaces/statuses";

export type FlowPoint = { day: string; todo: number; doing: number; done: number };

export type FlowEvent = { at: string; fromCategory?: StatusCategory; toCategory?: StatusCategory };

export type FlowIssue = {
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

function categoryAt(issue: FlowIssue, day: string): StatusCategory | null {
  if (dayOf(issue.createdAt) > day) return null;
  // Category before the first recorded change: that event's `from`, else today's.
  let category: StatusCategory = issue.events[0]?.fromCategory ?? issue.currentCategory;
  for (const event of issue.events) {
    if (dayOf(event.at) > day) break;
    if (event.toCategory) category = event.toCategory;
  }
  return category;
}

/**
 * Issues per status category at the end of each of the last `days` days,
 * derived from `status_changed` events (payloads carry from/to categories;
 * pre-Phase-1 rows fall back to the legacy key mapping). Pure: the loader
 * below only fetches rows.
 */
export function cumulativeFlow(issues: FlowIssue[], days: number, todayIso: string): FlowPoint[] {
  const today = Date.parse(`${dayOf(todayIso)}T00:00:00Z`);
  const points: FlowPoint[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today - offset * 86_400_000);
    const day = date.toISOString().slice(0, 10);
    const point: FlowPoint = { day, todo: 0, doing: 0, done: 0 };
    for (const issue of issues) {
      const category = categoryAt(issue, day);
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
 * Loads one project's issues + status history and folds them into daily
 * category counts. Bounded by the reporting window: only in-window events
 * plus each issue's latest pre-window event are read (that one event
 * carries the category the issue entered the window with), instead of
 * the project's entire event history. The fold itself stays in JS over
 * at most `days` points.
 */
export async function getCumulativeFlow(ctx: Ctx, workspaceId: string, projectKey: string, days = 30): Promise<FlowPoint[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const windowStart = new Date(todayStart.getTime() - (days - 1) * 86_400_000);
  const windowEnd = new Date(todayStart.getTime() + 86_400_000);
  const [statusRows, issueRows] = await Promise.all([
    db.select({ id: ST.id, category: ST.category }).from(ST).where(eq(ST.workspaceId, workspaceId)),
    db
      .select({ id: I.id, createdAt: I.createdAt, statusId: I.statusId })
      .from(I)
      .where(and(eq(I.projectId, project.id), isNull(I.deletedAt), lt(I.createdAt, windowEnd))),
  ]);
  const categoryByStatusId = new Map(statusRows.map((row) => [row.id, row.category]));
  const ids = issueRows.map((row) => row.id);
  const eventsByIssue = new Map<string, FlowEvent[]>();
  if (ids.length > 0) {
    const inWindow = await db
      .select({ issueId: IE.issueId, payload: IE.payload, createdAt: IE.createdAt })
      .from(IE)
      .where(and(eq(IE.type, "status_changed"), inArray(IE.issueId, ids), gte(IE.createdAt, windowStart)))
      .orderBy(asc(IE.createdAt), asc(IE.id));
    // Latest pre-window event per issue (DISTINCT ON keeps the first row
    // per issue under the ordering).
    const preWindow = await db.execute<{ issue_id: string; payload: Record<string, unknown> | null; created_at: Date }>(
      sql`select distinct on (issue_id) issue_id, payload, created_at
          from issue_events
          where type = 'status_changed' and issue_id in (${sql.join(
            ids.map((id) => sql`${id}`),
            sql`, `,
          )}) and created_at < ${windowStart}
          order by issue_id, created_at desc, id desc`,
    );
    for (const row of preWindow.rows) {
      const list = eventsByIssue.get(row.issue_id) ?? [];
      list.push(eventFromPayload(row.payload, new Date(row.created_at).toISOString()));
      eventsByIssue.set(row.issue_id, list);
    }
    for (const row of inWindow) {
      const list = eventsByIssue.get(row.issueId) ?? [];
      list.push(eventFromPayload(row.payload as Record<string, unknown>, row.createdAt.toISOString()));
      eventsByIssue.set(row.issueId, list);
    }
    for (const list of eventsByIssue.values()) list.sort((a, b) => a.at.localeCompare(b.at));
  }
  const flowIssues: FlowIssue[] = issueRows.map((row) => ({
    createdAt: row.createdAt.toISOString(),
    currentCategory: categoryByStatusId.get(row.statusId) ?? "todo",
    events: eventsByIssue.get(row.id) ?? [],
  }));
  return cumulativeFlow(flowIssues, days, new Date().toISOString());
}
