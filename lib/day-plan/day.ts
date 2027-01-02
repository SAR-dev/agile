import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems, workSessions } from "@/db/schema/day-plan";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { workspaces } from "@/db/schema/workspaces";
import type { Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";
import { effectiveEnd, itemColumns, todayIn, toSessionView } from "./shared";
import { loadPlanSources, sourceKey } from "./sources";
import { roundSpan, roundStartDown, secondsWithinDay, zonedDayEnd, zonedDayStart } from "./time";
import type { MeetingView, PlanItemView, PlanSourceRef, WorkPlanSourceType } from "./types";

/**
 * The one reading of "a person's day", shared by the day view, the reports and
 * the team view: which items and meetings belong to it, what others may see,
 * and how time is counted. Change the rules here, not in a caller.
 */

/** A tracked interval, already cut at the 12-hour cap (but not at the day edges) and rounded outward to half hours for display. */
export type DaySession = { id: string; itemId: string; start: Date; end: Date; running: boolean };

export type PersonDay = {
  items: PlanItemView[];
  meetings: MeetingView[];
  /** The listed items' sessions that reach into the day. */
  sessions: DaySession[];
};

/**
 * Resolve another person's sources for a viewer: the owner's access decides
 * which sources exist, and the viewer's access decides which titles and links
 * are shown. Anything the viewer cannot open stays unavailable (P8), so a
 * restricted-project or restricted-page title never reaches the team view.
 */
export async function sourcesFor(
  ctx: Ctx,
  workspaceId: string,
  ownerId: string,
  refs: { sourceType: WorkPlanSourceType; sourceId: string; plainText?: string | null }[],
) {
  if (refs.length === 0) return new Map<string, PlanSourceRef>();
  const reader = ownerId === ctx.userId ? ctx : await loadCtxForUser(ownerId, workspaceId);
  const ownerSources = await loadPlanSources(reader, workspaceId, refs);
  if (ownerId === ctx.userId) return ownerSources;
  const viewerSources = await loadPlanSources(ctx, workspaceId, refs);
  const visible = new Map<string, PlanSourceRef>();
  for (const [key, value] of ownerSources) {
    if (viewerSources.has(key)) visible.set(key, value);
  }
  return visible;
}

type OwnedRef = { userId: string; sourceType: WorkPlanSourceType; sourceId: string; plainText?: string | null };

/**
 * `sourcesFor` for several owners. The viewer's access is read once for
 * everything, and an owner's only when there is a linked source the viewer can
 * open, so people with nothing to resolve cost no queries.
 */
async function sourcesByOwner(ctx: Ctx, workspaceId: string, userIds: string[], refs: OwnedRef[]) {
  const viewerSources = await loadPlanSources(ctx, workspaceId, refs);
  const entries = await Promise.all(
    userIds.map(async (userId) => {
      if (userId === ctx.userId) return [userId, viewerSources] as const;
      const own = refs.filter((ref) => ref.userId === userId && viewerSources.has(sourceKey(ref.sourceType, ref.sourceId)));
      const linked = own.filter((ref) => ref.sourceType !== "text");
      const found = linked.length
        ? await loadPlanSources(await loadCtxForUser(userId, workspaceId), workspaceId, linked)
        : new Map<string, PlanSourceRef>();
      for (const ref of own) {
        const key = sourceKey(ref.sourceType, ref.sourceId);
        const text = ref.sourceType === "text" ? viewerSources.get(key) : undefined;
        if (text) found.set(key, text);
      }
      return [userId, found] as const;
    }),
  );
  return new Map(entries);
}

/** The meetings each person has hidden from others, as `userId:meetingId`. */
export async function hiddenMeetingKeys(workspaceId: string, userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ userId: workPlanItems.userId, id: workPlanItems.sourceId })
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        inArray(workPlanItems.userId, userIds),
        eq(workPlanItems.sourceType, "meeting"),
        eq(workPlanItems.hiddenFromOthers, true),
      ),
    );
  return new Set(rows.map((row) => `${row.userId}:${row.id}`));
}

/**
 * The attendees' meetings on that day. A timed meeting belongs to the day its
 * time falls on in the viewer's zone (`meetingDate` was derived in its
 * creator's); an all-day one to its date.
 */
async function meetingRows(workspaceId: string, userIds: string[], day: string, timeZone: string) {
  const dayStart = zonedDayStart(day, timeZone);
  const rows = await db
    .select({
      id: meetings.id,
      userId: meetingAttendees.userId,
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
        inArray(meetingAttendees.userId, userIds),
        or(
          and(isNull(meetings.startsAt), eq(meetings.meetingDate, day)),
          // A week back is far longer than any meeting; the exact overlap is checked below.
          and(gte(meetings.startsAt, new Date(dayStart.getTime() - 7 * 86_400_000)), lt(meetings.startsAt, zonedDayEnd(day, timeZone))),
        ),
        isNull(meetings.archivedAt),
      ),
    )
    .orderBy(asc(meetings.startsAt));
  return rows.filter((row) => {
    if (!row.startsAt || row.startsAt >= dayStart) return true;
    return row.startsAt.getTime() + (row.durationMinutes ?? 0) * 60_000 > dayStart.getTime();
  });
}

/**
 * One day for several people. Rows are read in a fixed number of queries;
 * sources also need each owner's access (see `sourcesByOwner`). `ownHidden` keeps the viewer's own
 * hidden items; nobody ever gets another person's. An item belongs to the
 * day by its picked date, or by its planned time falling on the day in the
 * viewer's timezone.
 */
export async function loadDays(
  ctx: Ctx,
  workspaceId: string,
  input: { day: string; timeZone: string; userIds: string[]; ownHidden: boolean },
): Promise<Map<string, PersonDay>> {
  const { day, timeZone, userIds, ownHidden } = input;
  if (userIds.length === 0) return new Map();
  const dayStart = zonedDayStart(day, timeZone);
  const dayEnd = zonedDayEnd(day, timeZone);
  const shown = eq(workPlanItems.hiddenFromOthers, false);
  const visible = ownHidden ? or(shown, eq(workPlanItems.userId, ctx.userId)) : shown;
  const scoped = and(eq(workPlanItems.workspaceId, workspaceId), inArray(workPlanItems.userId, userIds), visible);

  // An item with a planned time belongs to the day that time falls on in the
  // viewer's timezone (it is a real instant); an item without one stays on
  // the date its owner picked.
  const planned = await db
    .select(itemColumns)
    .from(workPlanItems)
    .where(
      and(
        scoped,
        or(
          and(isNull(workPlanItems.plannedStartAt), eq(workPlanItems.day, day)),
          and(isNotNull(workPlanItems.plannedStartAt), lt(workPlanItems.plannedStartAt, dayEnd), gt(workPlanItems.plannedEndAt, dayStart)),
        ),
      ),
    )
    .orderBy(asc(workPlanItems.rank));

  // Sessions that reach into this day, whichever day their item was planned for
  // (a timer running past midnight, or started on an item of another day).
  const overlapping = await db
    .select({ ...itemColumns, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt })
    .from(workSessions)
    .innerJoin(workPlanItems, eq(workPlanItems.id, workSessions.planItemId))
    .where(and(scoped, lt(workSessions.startedAt, dayEnd), or(isNull(workSessions.endedAt), gte(workSessions.endedAt, dayStart))))
    .orderBy(asc(workSessions.startedAt));
  // A forgotten timer past the cap no longer reaches today, but its owner still needs to see it to stop it.
  const stoppable = ownHidden && day === todayIn(timeZone);
  const worked = overlapping.filter(
    (row) =>
      effectiveEnd(row.startedAt, row.endedAt) > dayStart ||
      row.startedAt >= dayStart ||
      (stoppable && !row.endedAt && row.userId === ctx.userId),
  );
  const workedIds = new Set(worked.map((row) => row.id));
  const plannedIds = new Set(planned.map((item) => item.id));
  const carried = new Map(worked.filter((row) => !plannedIds.has(row.id)).map((row) => [row.id, row]));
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

  const rows = await meetingRows(workspaceId, userIds, day, timeZone);
  const hidden = await hiddenMeetingKeys(workspaceId, userIds);
  const secondsToday = (session: { startedAt: Date; endedAt: Date | null }) =>
    secondsWithinDay(session.startedAt, effectiveEnd(session.startedAt, session.endedAt), day, timeZone);

  const resolved = await sourcesByOwner(ctx, workspaceId, userIds, items);

  const out = new Map<string, PersonDay>();
  for (const userId of userIds) {
    const own = items.filter((item) => item.userId === userId);
    const sources = resolved.get(userId);
    const daySessions: DaySession[] = [];
    const viewItems: PlanItemView[] = own.map((item) => {
      // Planned onto this day (by date or planned time) is not carried, whatever date it was picked for.
      const isCarried = !plannedIds.has(item.id);
      const all = sessions.filter((session) => session.planItemId === item.id);
      for (const session of all) {
        const end = effectiveEnd(session.startedAt, session.endedAt);
        if (session.startedAt < dayEnd && (end > dayStart || session.startedAt >= dayStart)) {
          const span = roundSpan(session.startedAt, end, timeZone);
          daySessions.push({ id: session.id, itemId: item.id, start: span.start, end: span.end, running: !session.endedAt });
        }
      }
      const listed = all.filter((session) => !isCarried || secondsToday(session) > 0 || !session.endedAt);
      return {
        id: item.id,
        day: item.day,
        sourceType: item.sourceType,
        sourceId: item.sourceId,
        source: sources?.get(sourceKey(item.sourceType, item.sourceId)) ?? null,
        status: item.status,
        note: item.note,
        plannedStartsAt: item.plannedStartAt?.toISOString() ?? null,
        plannedEndedAt: item.plannedEndAt?.toISOString() ?? null,
        plainText: item.plainText,
        blocked: item.blocked,
        blockerReason: item.blockedReason,
        hidden: item.hidden,
        rank: item.rank,
        sessions: listed.map((session) => toSessionView(session, timeZone)),
        carried: isCarried,
        rolledOver: false,
      };
    });
    const meetingViews: MeetingView[] = rows.flatMap((row) => {
      const isHidden = hidden.has(`${userId}:${row.id}`);
      if (row.userId !== userId || (isHidden && !(ownHidden && userId === ctx.userId))) return [];
      const { startsAt } = row;
      const endsAt = startsAt && row.durationMinutes ? new Date(startsAt.getTime() + row.durationMinutes * 60_000) : null;
      const span = startsAt && endsAt ? roundSpan(startsAt, endsAt, timeZone) : null;
      return {
        id: row.id,
        title: row.title,
        startsAt: span?.start.toISOString() ?? (startsAt ? roundStartDown(startsAt, timeZone).toISOString() : `${day}T00:00:00.000Z`),
        endsAt: span?.end.toISOString() ?? null,
        allDay: !startsAt,
        done: endsAt ? endsAt <= now() : day < todayIn(timeZone),
        hidden: isHidden,
        href: `/w/${row.slug}/meetings/${row.id}`,
      };
    });
    out.set(userId, { items: viewItems, meetings: meetingViews, sessions: daySessions });
  }
  return out;
}
