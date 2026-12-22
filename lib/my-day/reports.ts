import { and, asc, eq, gte, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { workPlanItems, workSessions } from "@/db/schema/my-day";
import { memberships, workspaces } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";
import { calendarDaySchema } from "./schemas";
import { effectiveEnd, itemColumns, scope, timeZoneFor, todayIn, toSessionView } from "./shared";
import { loadPlanSources, sourceKey } from "./sources";
import { addDays, coveredSeconds, secondsWithinDay, zonedDayEnd, zonedDayStart } from "./time";
import type { DailyReport, DayTotals, DayView, MeetingView, PlanItemView, PlanSourceRef, RangeReport, WorkPlanSourceType } from "./types";

/** Day views and reports: what a person did on a day and in a range, with the totals both share. */

/** Another person is readable only while they belong to the workspace. */
async function assertPerson(ctx: Ctx, workspaceId: string, userId: string): Promise<void> {
  if (userId === ctx.userId) return;
  const [row] = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "myDay.personNotFound" });
}

/**
 * Titles are not masked between members (plan, "Permissions"): another
 * person's sources are resolved with the owner's access, so every member reads
 * the title and opening the link still checks their own. A source the owner can
 * no longer read stays unavailable.
 */
async function sourcesFor(ctx: Ctx, workspaceId: string, ownerId: string, refs: { sourceType: WorkPlanSourceType; sourceId: string }[]) {
  if (refs.length === 0) return new Map<string, PlanSourceRef>();
  const reader = ownerId === ctx.userId ? ctx : await loadCtxForUser(ownerId, workspaceId);
  return loadPlanSources(reader, workspaceId, refs);
}

/** One day of one person, with sources resolved and time split at midnight. */
async function buildDay(ctx: Ctx, workspaceId: string, input: { day: string; userId: string; timeZone: string }): Promise<DayView> {
  scope(ctx, workspaceId);
  await assertPerson(ctx, workspaceId, input.userId);
  const day = calendarDaySchema.parse(input.day);
  const own = input.userId === ctx.userId;
  const dayStart = zonedDayStart(day, input.timeZone);
  const dayEnd = zonedDayEnd(day, input.timeZone);
  // Hidden items leave every other view, never the owner's.
  const visible = own ? undefined : eq(workPlanItems.hiddenFromOthers, false);

  const planned = await db
    .select(itemColumns)
    .from(workPlanItems)
    .where(and(eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.userId, input.userId), eq(workPlanItems.day, day), visible))
    .orderBy(asc(workPlanItems.rank));

  // Sessions that reach into this day, whichever day their item was planned for
  // (a timer running past midnight, or started on an item of another day).
  const overlapping = await db
    .select({ ...itemColumns, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt })
    .from(workSessions)
    .innerJoin(workPlanItems, eq(workPlanItems.id, workSessions.planItemId))
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, input.userId),
        lt(workSessions.startedAt, dayEnd),
        or(isNull(workSessions.endedAt), gte(workSessions.endedAt, dayStart)),
        visible,
      ),
    )
    .orderBy(asc(workSessions.startedAt));
  const workedIds = new Set(overlapping.filter((row) => effectiveEnd(row.startedAt, row.endedAt) > dayStart).map((row) => row.id));
  const plannedIds = new Set(planned.map((item) => item.id));
  const carried = new Map(overlapping.filter((row) => workedIds.has(row.id) && !plannedIds.has(row.id)).map((row) => [row.id, row]));
  // A meeting row only carries the hide flag; it is listed with the meetings unless time was tracked on it.
  const items = [...planned.filter((item) => item.sourceType !== "meeting" || workedIds.has(item.id)), ...carried.values()];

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

  const sources = await sourcesFor(ctx, workspaceId, input.userId, items);
  const secondsToday = (session: { startedAt: Date; endedAt: Date | null }) =>
    secondsWithinDay(session.startedAt, effectiveEnd(session.startedAt, session.endedAt), day, input.timeZone);

  const viewItems: PlanItemView[] = items.map((item) => {
    const isCarried = item.day !== day;
    const itemSessions = sessions.filter(
      (session) => session.planItemId === item.id && (!isCarried || secondsToday(session) > 0 || !session.endedAt),
    );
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
      seconds: itemSessions.reduce((sum, session) => sum + secondsToday(session), 0),
      carried: isCarried,
      rolledOver: false,
    };
  });

  const meetings = await meetingsForDay(workspaceId, input.userId, day, input.timeZone, own);

  const totals: DayTotals = {
    itemSeconds: viewItems.reduce((sum, item) => sum + item.seconds, 0),
    meetingSeconds: meetings.reduce((sum, meeting) => sum + meeting.seconds, 0),
    spanSeconds: coveredSeconds(
      sessions.map((session) => ({
        start: new Date(Math.max(session.startedAt.getTime(), dayStart.getTime())),
        end: new Date(Math.min(effectiveEnd(session.startedAt, session.endedAt).getTime(), dayEnd.getTime())),
      })),
    ),
  };

  return { day, userId: input.userId, timeZone: input.timeZone, items: viewItems, meetings, totals };
}

/** The meetings the person has hidden from others. */
async function hiddenMeetingIds(workspaceId: string, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ id: workPlanItems.sourceId })
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, userId),
        eq(workPlanItems.sourceType, "meeting"),
        eq(workPlanItems.hiddenFromOthers, true),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/**
 * Meetings the person attends on that day, cut at the day edges, done once they
 * are over. A timed meeting belongs to the day its time falls on in the viewer's
 * zone (`meetingDate` was derived in its creator's); an all-day one to its date.
 */
async function meetingsForDay(workspaceId: string, userId: string, day: string, timeZone: string, own: boolean): Promise<MeetingView[]> {
  const dayStart = zonedDayStart(day, timeZone);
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
        or(
          and(isNull(meetings.startsAt), eq(meetings.meetingDate, day)),
          // A week back is far longer than any meeting; the exact overlap is checked below.
          and(gte(meetings.startsAt, new Date(dayStart.getTime() - 7 * 86_400_000)), lt(meetings.startsAt, zonedDayEnd(day, timeZone))),
        ),
        isNull(meetings.archivedAt),
      ),
    )
    .orderBy(asc(meetings.startsAt));
  const hidden = await hiddenMeetingIds(workspaceId, userId);
  return rows.flatMap((row) => {
    const startsAt = row.startsAt;
    const endsAt = startsAt && row.durationMinutes ? new Date(startsAt.getTime() + row.durationMinutes * 60_000) : null;
    if (startsAt && startsAt < dayStart && !(endsAt && endsAt > dayStart)) return [];
    if (!own && hidden.has(row.id)) return [];
    return {
      id: row.id,
      title: row.title,
      startsAt: startsAt?.toISOString() ?? `${day}T00:00:00.000Z`,
      endsAt: endsAt?.toISOString() ?? null,
      allDay: !startsAt,
      seconds: startsAt && endsAt ? secondsWithinDay(startsAt, endsAt, day, timeZone) : 0,
      done: endsAt ? endsAt <= now() : day < todayIn(timeZone),
      hidden: hidden.has(row.id),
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
  const hidden = userId === ctx.userId ? new Set<string>() : await hiddenMeetingIds(workspaceId, userId);
  const meetingSeconds = meetingRows.reduce((sum, row) => {
    if (!row.startsAt || !row.durationMinutes || hidden.has(row.id)) return sum;
    const start = Math.max(row.startsAt.getTime(), rangeStart.getTime());
    const end = Math.min(row.startsAt.getTime() + row.durationMinutes * 60_000, rangeEnd.getTime());
    return sum + Math.max(0, Math.round((end - start) / 1000));
  }, 0);

  const [person] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  if (!person) throw new NotFoundError({ key: "myDay.personNotFound" });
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
