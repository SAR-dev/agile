import { and, asc, eq, gte, isNull, lt, ne, or } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems, workSessions } from "@/db/schema/day-plan";
import { users } from "@/db/schema/identity";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { memberships } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { hiddenMeetingKeys, loadDays, sourcesFor } from "./day";
import { calendarDaySchema } from "./schemas";
import { effectiveEnd, itemColumns, scope, timeZoneFor, todayIn } from "./shared";
import { sourceKey } from "./sources";
import { addDays, coveredSeconds, zonedDayEnd, zonedDayStart } from "./time";
import type { DailyReport, DayTotals, DayView, RangeReport } from "./types";

/** Day views and reports: what a person did on a day and in a range, with the totals both share. */

/**
 * Another person is readable only while they belong to the workspace and use
 * Day plan (have planned something): someone who never did has agreed to nothing,
 * and their meetings must not show up in a report.
 */
async function assertPerson(ctx: Ctx, workspaceId: string, userId: string): Promise<void> {
  if (userId === ctx.userId) return;
  const [row] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .innerJoin(workPlanItems, and(eq(workPlanItems.userId, memberships.userId), eq(workPlanItems.workspaceId, memberships.workspaceId)))
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "dayPlan.personNotFound" });
}

/** One day of one person, with sources resolved and time split at midnight. */
async function buildDay(ctx: Ctx, workspaceId: string, input: { day: string; userId: string; timeZone: string }): Promise<DayView> {
  scope(ctx, workspaceId);
  await assertPerson(ctx, workspaceId, input.userId);
  const day = calendarDaySchema.parse(input.day);
  const { userId, timeZone } = input;
  const days = await loadDays(ctx, workspaceId, { day, timeZone, userIds: [userId], ownHidden: true });
  const { items, meetings, sessions } = days.get(userId) ?? { items: [], meetings: [], sessions: [] };
  const dayStart = zonedDayStart(day, timeZone);
  const dayEnd = zonedDayEnd(day, timeZone);

  const totals: DayTotals = {
    itemSeconds: items.reduce((sum, item) => sum + item.seconds, 0),
    meetingSeconds: meetings.reduce((sum, meeting) => sum + meeting.seconds, 0),
    spanSeconds: coveredSeconds(
      sessions.map((session) => ({
        start: new Date(Math.max(session.start.getTime(), dayStart.getTime())),
        end: new Date(Math.min(session.end.getTime(), dayEnd.getTime())),
      })),
    ),
  };

  return { day, userId, timeZone, items, meetings, totals };
}

/** One person's plan for one day (self by default). Others see it without hidden items. */
export async function listDay(
  ctx: Ctx,
  workspaceId: string,
  input: { day?: string; userId?: string; timeZone?: string } = {},
): Promise<DayView> {
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  return buildDay(ctx, workspaceId, { day: input.day ?? todayIn(timeZone), userId: input.userId ?? ctx.userId, timeZone });
}
export async function dailyReport(
  ctx: Ctx,
  workspaceId: string,
  input: { day?: string; userId?: string; timeZone?: string } = {},
): Promise<DailyReport> {
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  const day = input.day ?? todayIn(timeZone);
  const userId = input.userId ?? ctx.userId;
  const view = await buildDay(ctx, workspaceId, { day, userId, timeZone });
  const own = userId === ctx.userId;
  const previous = await db
    .select(itemColumns)
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, userId),
        eq(workPlanItems.day, addDays(day, -1)),
        eq(workPlanItems.status, "planned"),
        ne(workPlanItems.sourceType, "meeting"),
        own ? undefined : eq(workPlanItems.hiddenFromOthers, false),
      ),
    )
    .orderBy(asc(workPlanItems.rank));
  const unfinished = new Set(previous.map((item) => sourceKey(item.sourceType, item.sourceId)));
  const inPlan = new Set(view.items.filter((item) => !item.carried).map((item) => sourceKey(item.sourceType, item.sourceId)));
  // Only the owner can carry items over, and only those not already in the day.
  const pending = own ? previous.filter((item) => !inPlan.has(sourceKey(item.sourceType, item.sourceId))) : [];
  const sources = await sourcesFor(ctx, workspaceId, userId, pending);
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
  };
}

/** Any range for one person (any member may run it for anyone who uses Day plan). */
export async function rangeReport(
  ctx: Ctx,
  workspaceId: string,
  input: { from: string; to: string; userId?: string; timeZone?: string },
): Promise<RangeReport> {
  scope(ctx, workspaceId);
  const timeZone = await timeZoneFor(ctx, input.timeZone);
  const from = calendarDaySchema.parse(input.from);
  const to = calendarDaySchema.parse(input.to);
  if (to < from) throw new ValidationError({ key: "invalidInput" }, { to: "beforeFrom" });
  const userId = input.userId ?? ctx.userId;
  await assertPerson(ctx, workspaceId, userId);
  const rangeStart = zonedDayStart(from, timeZone);
  const rangeEnd = zonedDayEnd(to, timeZone);

  const sessions = await db
    .select({
      planItemId: workSessions.planItemId,
      startedAt: workSessions.startedAt,
      endedAt: workSessions.endedAt,
      sourceType: workPlanItems.sourceType,
      sourceId: workPlanItems.sourceId,
      hidden: workPlanItems.hiddenFromOthers,
    })
    .from(workSessions)
    .innerJoin(workPlanItems, eq(workPlanItems.id, workSessions.planItemId))
    .where(
      and(
        eq(workSessions.workspaceId, workspaceId),
        eq(workSessions.userId, userId),
        lt(workSessions.startedAt, rangeEnd),
        or(isNull(workSessions.endedAt), gte(workSessions.endedAt, rangeStart)),
        userId === ctx.userId ? undefined : eq(workPlanItems.hiddenFromOthers, false),
      ),
    );

  const perItem = new Map<string, { sourceType: (typeof sessions)[number]["sourceType"]; sourceId: string; seconds: number }>();
  let itemSeconds = 0;
  const intervals: { start: Date; end: Date }[] = [];
  for (const session of sessions) {
    const end = effectiveEnd(session.startedAt, session.endedAt);
    const start = new Date(Math.max(session.startedAt.getTime(), rangeStart.getTime()));
    const stop = new Date(Math.min(end.getTime(), rangeEnd.getTime()));
    if (stop <= start) continue;
    const seconds = Math.round((stop.getTime() - start.getTime()) / 1000);
    itemSeconds += seconds;
    intervals.push({ start, end: stop });
    const key = sourceKey(session.sourceType, session.sourceId);
    const entry = perItem.get(key) ?? { sourceType: session.sourceType, sourceId: session.sourceId, seconds: 0 };
    entry.seconds += seconds;
    perItem.set(key, entry);
  }

  const meetingRows = await db
    .select({ id: meetings.id, startsAt: meetings.startsAt, durationMinutes: meetings.durationMinutes })
    .from(meetings)
    .innerJoin(meetingAttendees, eq(meetingAttendees.meetingId, meetings.id))
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        eq(meetingAttendees.userId, userId),
        gte(meetings.startsAt, new Date(rangeStart.getTime() - 7 * 86_400_000)),
        lt(meetings.startsAt, rangeEnd),
        isNull(meetings.archivedAt),
      ),
    );
  const hidden = userId === ctx.userId ? new Set<string>() : await hiddenMeetingKeys(workspaceId, [userId]);
  const meetingSeconds = meetingRows.reduce((sum, row) => {
    if (!row.startsAt || !row.durationMinutes || hidden.has(`${userId}:${row.id}`)) return sum;
    const start = Math.max(row.startsAt.getTime(), rangeStart.getTime());
    const end = Math.min(row.startsAt.getTime() + row.durationMinutes * 60_000, rangeEnd.getTime());
    return sum + Math.max(0, Math.round((end - start) / 1000));
  }, 0);

  const [person] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  if (!person) throw new NotFoundError({ key: "dayPlan.personNotFound" });
  const sources = await sourcesFor(
    ctx,
    workspaceId,
    userId,
    [...perItem.values()].map((entry) => ({ sourceType: entry.sourceType, sourceId: entry.sourceId })),
  );
  return {
    from,
    to,
    userId,
    timeZone,
    person: { userId, name: person.name, itemSeconds, meetingSeconds, spanSeconds: coveredSeconds(intervals) },
    items: [...perItem.entries()]
      .map(([key, entry]) => ({
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        source: sources.get(key) ?? null,
        seconds: entry.seconds,
      }))
      .sort((a, b) => b.seconds - a.seconds),
  };
}
