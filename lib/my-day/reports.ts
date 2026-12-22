import { and, asc, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { workPlanItems, workSessions } from "@/db/schema/my-day";
import { workspaces } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { calendarDaySchema } from "./schemas";
import { itemColumns, scope, timeZoneFor, todayIn, toSessionView } from "./shared";
import { loadPlanSources, sourceKey } from "./sources";
import { addDays, coveredSeconds, daysBetween, secondsWithinDay, splitByDay, zonedDayEnd, zonedDayStart } from "./time";
import type { DailyReport, DayTotals, DayView, MeetingView, PlanItemView, RangeReport } from "./types";

/** Day views and reports: what a person did on a day and in a range, with the totals both share. */

/** One day of one person, with sources resolved and time split at midnight. */
async function buildDay(ctx: Ctx, workspaceId: string, input: { day: string; userId: string; timeZone: string }): Promise<DayView> {
  scope(ctx, workspaceId);
  const day = calendarDaySchema.parse(input.day);
  const own = input.userId === ctx.userId;

  const items = await db
    .select(itemColumns)
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, input.userId),
        eq(workPlanItems.day, day),
        // Hidden items leave every other view, never the owner's.
        own ? undefined : eq(workPlanItems.hiddenFromOthers, false),
      ),
    )
    .orderBy(asc(workPlanItems.rank));

  const itemIds = items.map((item) => item.id);
  const sessions = itemIds.length
    ? await db
        .select({
          id: workSessions.id,
          planItemId: workSessions.planItemId,
          startedAt: workSessions.startedAt,
          endedAt: workSessions.endedAt,
        })
        .from(workSessions)
        .where(inArray(workSessions.planItemId, itemIds))
        .orderBy(asc(workSessions.startedAt))
    : [];

  const sources = await loadPlanSources(ctx, workspaceId, items);

  const viewItems: PlanItemView[] = items.map((item) => {
    const itemSessions = sessions.filter((session) => session.planItemId === item.id);
    return {
      id: item.id,
      day: item.day,
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      source: sources.get(sourceKey(item.sourceType, item.sourceId)) ?? null,
      status: item.status,
      note: item.note,
      hidden: item.hidden,
      rank: item.rank,
      sessions: itemSessions.map(toSessionView),
      seconds: itemSessions.reduce(
        (sum, session) => sum + secondsWithinDay(session.startedAt, session.endedAt ?? now(), day, input.timeZone),
        0,
      ),
    };
  });

  const meetings = await meetingsForDay(workspaceId, input.userId, day, input.timeZone);

  const totals: DayTotals = {
    itemSeconds: viewItems.reduce((sum, item) => sum + item.seconds, 0),
    meetingSeconds: meetings.reduce((sum, meeting) => sum + meeting.seconds, 0),
    spanSeconds: coveredSeconds(
      sessions
        .map((session) => ({
          start: new Date(Math.max(session.startedAt.getTime(), zonedDayStart(day, input.timeZone).getTime())),
          end: new Date(Math.min((session.endedAt ?? now()).getTime(), zonedDayEnd(day, input.timeZone).getTime())),
        }))
        .filter((interval) => interval.end > interval.start),
    ),
  };

  return { day, userId: input.userId, timeZone: input.timeZone, items: viewItems, meetings, totals };
}

/** Meetings the person attends on that calendar day, cut at the day edges, done once they are over. */
async function meetingsForDay(workspaceId: string, userId: string, day: string, timeZone: string): Promise<MeetingView[]> {
  const rows = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      slug: workspaces.slug,
    })
    .from(meetings)
    .innerJoin(meetingAttendees, eq(meetingAttendees.meetingId, meetings.id))
    .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        eq(meetingAttendees.userId, userId),
        eq(meetings.meetingDate, day),
        isNull(meetings.archivedAt),
      ),
    )
    .orderBy(asc(meetings.startsAt));
  return rows.map((row) => {
    const startsAt = row.startsAt;
    const endsAt = startsAt && row.durationMinutes ? new Date(startsAt.getTime() + row.durationMinutes * 60_000) : null;
    return {
      id: row.id,
      title: row.title,
      startsAt: startsAt?.toISOString() ?? `${day}T00:00:00.000Z`,
      endsAt: endsAt?.toISOString() ?? null,
      allDay: !startsAt,
      seconds: startsAt && endsAt ? secondsWithinDay(startsAt, endsAt, day, timeZone) : 0,
      done: endsAt ? endsAt <= now() : day < todayIn(timeZone),
      href: `/w/${row.slug}/meetings/${row.id}`,
    };
  });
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
  const previous = await db
    .select(itemColumns)
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, userId),
        eq(workPlanItems.day, addDays(day, -1)),
        eq(workPlanItems.status, "planned"),
      ),
    )
    .orderBy(asc(workPlanItems.rank));
  const sources = await loadPlanSources(ctx, workspaceId, previous);
  return {
    ...view,
    carryover: previous.map((item) => ({
      id: item.id,
      sourceType: item.sourceType,
      sourceId: item.sourceId,
      source: sources.get(sourceKey(item.sourceType, item.sourceId)) ?? null,
    })),
  };
}

/** Any range for one person (any member may run it for anyone who uses My day). */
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
  const days = daysBetween(rangeStart, new Date(rangeEnd.getTime() - 1), timeZone);
  for (const session of sessions) {
    const end = session.endedAt ?? now();
    const start = new Date(Math.max(session.startedAt.getTime(), rangeStart.getTime()));
    const stop = new Date(Math.min(end.getTime(), rangeEnd.getTime()));
    if (stop <= start) continue;
    const split = splitByDay(start, stop, timeZone);
    const seconds = days.reduce((sum, day) => sum + (split.get(day) ?? 0), 0);
    itemSeconds += seconds;
    intervals.push({ start, end: stop });
    const key = sourceKey(session.sourceType, session.sourceId);
    const entry = perItem.get(key) ?? { sourceType: session.sourceType, sourceId: session.sourceId, seconds: 0 };
    entry.seconds += seconds;
    perItem.set(key, entry);
  }

  const meetingRows = await db
    .select({ startsAt: meetings.startsAt, durationMinutes: meetings.durationMinutes })
    .from(meetings)
    .innerJoin(meetingAttendees, eq(meetingAttendees.meetingId, meetings.id))
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        eq(meetingAttendees.userId, userId),
        gte(meetings.meetingDate, from),
        lt(meetings.meetingDate, addDays(to, 1)),
        isNull(meetings.archivedAt),
      ),
    );
  const meetingSeconds = meetingRows.reduce((sum, row) => {
    if (!row.startsAt || !row.durationMinutes) return sum;
    const start = Math.max(row.startsAt.getTime(), rangeStart.getTime());
    const end = Math.min(row.startsAt.getTime() + row.durationMinutes * 60_000, rangeEnd.getTime());
    return sum + Math.max(0, Math.round((end - start) / 1000));
  }, 0);

  const [person] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  if (!person) throw new NotFoundError({ key: "myDay.personNotFound" });
  const sources = await loadPlanSources(
    ctx,
    workspaceId,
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
