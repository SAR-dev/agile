import { and, asc, eq, inArray, isNull } from "drizzle-orm";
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

/** Loads one project's issues + status history and folds them into daily category counts. */
export async function getCumulativeFlow(ctx: Ctx, workspaceId: string, projectKey: string, days = 30): Promise<FlowPoint[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const [statusRows, issueRows] = await Promise.all([
    db.select({ id: ST.id, category: ST.category }).from(ST).where(eq(ST.workspaceId, workspaceId)),
    db
      .select({ id: I.id, createdAt: I.createdAt, statusId: I.statusId })
      .from(I)
      .where(and(eq(I.projectId, project.id), isNull(I.deletedAt))),
  ]);
  const categoryByStatusId = new Map(statusRows.map((row) => [row.id, row.category]));
  const ids = issueRows.map((row) => row.id);
  const eventRows =
    ids.length === 0
      ? []
      : await db
          .select({ issueId: IE.issueId, payload: IE.payload, createdAt: IE.createdAt })
          .from(IE)
          .where(and(eq(IE.type, "status_changed"), inArray(IE.issueId, ids)))
          .orderBy(asc(IE.createdAt));
  const eventsByIssue = new Map<string, FlowEvent[]>();
  for (const row of eventRows) {
    const payload = row.payload as Record<string, unknown>;
    const toCategory =
      (typeof payload.toCategory === "string" ? (payload.toCategory as StatusCategory) : undefined) ??
      (typeof payload.to === "string" ? LEGACY_CATEGORY[payload.to] : undefined);
    const fromCategory =
      (typeof payload.fromCategory === "string" ? (payload.fromCategory as StatusCategory) : undefined) ??
      (typeof payload.from === "string" ? LEGACY_CATEGORY[payload.from] : undefined);
    const list = eventsByIssue.get(row.issueId) ?? [];
    list.push({ at: row.createdAt.toISOString(), fromCategory, toCategory });
    eventsByIssue.set(row.issueId, list);
  }
  const flowIssues: FlowIssue[] = issueRows.map((row) => ({
    createdAt: row.createdAt.toISOString(),
    currentCategory: categoryByStatusId.get(row.statusId) ?? "todo",
    events: eventsByIssue.get(row.id) ?? [],
  }));
  return cumulativeFlow(flowIssues, days, new Date().toISOString());
}
