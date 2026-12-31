import { and, asc, eq, gte, isNull, lt, max, ne, or } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems, workSessions } from "@/db/schema/day-plan";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { loadDays, sourcesFor } from "./day";
import { calendarDaySchema } from "./schemas";
import { effectiveEnd, itemColumns, scope, timeZoneFor, todayIn } from "./shared";
import { sourceKey } from "./sources";
import { splitByDay, zonedDayEnd, zonedDayStart } from "./time";
import type { DailyReport, DayView, RangeReport } from "./types";

/** Day views and reports: the caller's own day and history. There is no reading another person's day here. */

/** The caller's own day, with sources resolved and sessions split at midnight. */
async function buildDay(ctx: Ctx, workspaceId: string, input: { day: string; timeZone: string }): Promise<DayView> {
  scope(ctx, workspaceId);
  const day = calendarDaySchema.parse(input.day);
  const { timeZone } = input;
  const days = await loadDays(ctx, workspaceId, { day, timeZone, userIds: [ctx.userId], ownHidden: true });
  const { items, meetings } = days.get(ctx.userId) ?? { items: [], meetings: [] };
  return { day, userId: ctx.userId, timeZone, items, meetings };
}

/** The caller's plan for one day (their own hidden items included). */
export async function listDay(ctx: Ctx, workspaceId: string, input: { day?: string; timeZone?: string } = {}): Promise<DayView> {
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  return buildDay(ctx, workspaceId, { day: input.day ?? todayIn(timeZone), timeZone });
}

/** The caller's day plus yesterday's unfinished items, ready to carry over. */
export async function dailyReport(ctx: Ctx, workspaceId: string, input: { day?: string; timeZone?: string } = {}): Promise<DailyReport> {
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  const day = input.day ?? todayIn(timeZone);
  const view = await buildDay(ctx, workspaceId, { day, timeZone });
  // Carry over from the last day that had a plan, not only yesterday (Friday to Monday).
  const [lastPlanned] = await db
    .select({ day: max(workPlanItems.day) })
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, ctx.userId),
        lt(workPlanItems.day, day),
        // A meeting row only marks a hidden meeting; it is not a plan.
        ne(workPlanItems.sourceType, "meeting"),
      ),
    );
  const carryoverFrom = lastPlanned?.day ?? null;
  const previous = carryoverFrom
    ? await db
        .select(itemColumns)
        .from(workPlanItems)
        .where(
          and(
            eq(workPlanItems.workspaceId, workspaceId),
            eq(workPlanItems.userId, ctx.userId),
            eq(workPlanItems.day, carryoverFrom),
            eq(workPlanItems.status, "planned"),
            ne(workPlanItems.sourceType, "meeting"),
          ),
        )
        .orderBy(asc(workPlanItems.rank))
    : [];
  const unfinished = new Set(previous.map((item) => sourceKey(item.sourceType, item.sourceId)));
  const inPlan = new Set(view.items.filter((item) => !item.carried).map((item) => sourceKey(item.sourceType, item.sourceId)));
  // Only the owner can carry items over, and only those not already in the day.
  const pending = previous.filter((item) => !inPlan.has(sourceKey(item.sourceType, item.sourceId)));
  const sources = await sourcesFor(ctx, workspaceId, ctx.userId, pending);
  return {
    ...view,
    items: view.items.map((item) => ({
      ...item,
      rolledOver: !item.carried && unfinished.has(sourceKey(item.sourceType, item.sourceId)),
    })),
    carryover: pending.map((item) => ({
      id: item.id,
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      source: sources.get(sourceKey(item.sourceType, item.sourceId)) ?? null,
    })),
    carryoverFrom,
  };
}

/**
 * The caller's own history over a range: the items they worked on (a session
 * overlapping the day counts, split at midnight in their timezone), grouped
 * by day. No durations, no notes, no one else's work.
 */
export async function rangeReport(
  ctx: Ctx,
  workspaceId: string,
  input: { from: string; to: string; timeZone?: string },
): Promise<RangeReport> {
  scope(ctx, workspaceId);
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  const from = calendarDaySchema.parse(input.from);
  const to = calendarDaySchema.parse(input.to);
  if (to < from) throw new ValidationError({ key: "invalidInput" }, { to: "beforeFrom" });
  const rangeStart = zonedDayStart(from, timeZone);
  const rangeEnd = zonedDayEnd(to, timeZone);

  const sessions = await db
    .select({
      startedAt: workSessions.startedAt,
      endedAt: workSessions.endedAt,
      sourceType: workPlanItems.sourceType,
      sourceId: workPlanItems.sourceId,
      plainText: workPlanItems.planText,
    })
    .from(workSessions)
    .innerJoin(workPlanItems, eq(workPlanItems.id, workSessions.planItemId))
    .where(
      and(
        eq(workSessions.workspaceId, workspaceId),
        eq(workSessions.userId, ctx.userId),
        lt(workSessions.startedAt, rangeEnd),
        or(isNull(workSessions.endedAt), gte(workSessions.endedAt, rangeStart)),
      ),
    )
    .orderBy(asc(workSessions.startedAt));

  // One entry per source per day, in the order the work was first touched that day.
  const byDay = new Map<
    string,
    Map<string, { sourceType: (typeof sessions)[number]["sourceType"]; sourceId: string; plainText: string | null }>
  >();
  for (const session of sessions) {
    const start = new Date(Math.max(session.startedAt.getTime(), rangeStart.getTime()));
    const stop = new Date(Math.min(effectiveEnd(session.startedAt, session.endedAt).getTime(), rangeEnd.getTime()));
    if (stop <= start) continue;
    for (const day of splitByDay(start, stop, timeZone).keys()) {
      const items = byDay.get(day) ?? new Map();
      items.set(sourceKey(session.sourceType, session.sourceId), {
        sourceType: session.sourceType,
        sourceId: session.sourceId,
        plainText: session.plainText,
      });
      byDay.set(day, items);
    }
  }

  const refs = [...byDay.values()].flatMap((items) => [...items.values()]);
  const sources = await sourcesFor(ctx, workspaceId, ctx.userId, refs);
  return {
    from,
    to,
    userId: ctx.userId,
    timeZone,
    days: [...byDay.keys()].sort().map((day) => ({
      day,
      items: [...(byDay.get(day)?.values() ?? [])].map((entry) => ({
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        source: sources.get(sourceKey(entry.sourceType, entry.sourceId)) ?? null,
      })),
    })),
  };
}
