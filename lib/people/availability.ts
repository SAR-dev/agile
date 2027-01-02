/** What members are doing: the day comparison and the "busy" notes of the meeting form. */
import { and, asc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { memberships } from "@/db/schema/workspaces";
import { MINUTES_PER_DAY } from "@/lib/calendar/week-layout";
import { zonedParts } from "@/lib/calendar/zoned";
import { DEFAULT_MEETING_MINUTES } from "@/lib/meetings/calendar-model";
import { addDays, zonedInstant } from "@/lib/meetings/recurrence";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import { listLeave } from "./leave";
import type { AvailabilityQuery } from "./schemas";

export type Availability = "busy" | "leave";

export type PersonBlock = { id: string; title: string; startMinute: number; endMinute: number };
export type PersonColumn = { id: string; name: string; onLeave: boolean; allDay: { id: string; title: string }[]; blocks: PersonBlock[] };

/** Only current, active members of this workspace are ever reported on. */
async function activeMembers(workspaceId: string, userIds: readonly string[]) {
  if (userIds.length === 0) return [];
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.workspaceId, workspaceId)))
    .where(and(inArray(users.id, [...userIds]), isNull(users.deactivatedAt)))
    .orderBy(asc(users.name), asc(users.id));
}

/** Live meetings the members attend whose stored day is within one day of `date` (zones differ by less). */
async function meetingsAround(workspaceId: string, userIds: readonly string[], date: string, excludeId?: string) {
  if (userIds.length === 0) return [];
  return db
    .select({
      userId: meetingAttendees.userId,
      id: meetings.id,
      title: meetings.title,
      meetingDate: meetings.meetingDate,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
    })
    .from(meetings)
    .innerJoin(meetingAttendees, eq(meetingAttendees.meetingId, meetings.id))
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        inArray(meetingAttendees.userId, [...userIds]),
        isNull(meetings.archivedAt),
        gte(meetings.meetingDate, addDays(date, -1)),
        lte(meetings.meetingDate, addDays(date, 1)),
        excludeId ? ne(meetings.id, excludeId) : undefined,
      ),
    )
    .orderBy(asc(meetings.startsAt), asc(meetings.title));
}

type Timing = { startsAt: Date | null; durationMinutes: number | null; meetingDate: string };

/** The instants a meeting takes up: an all-day one covers its day in `timeZone`. */
function interval(meeting: Timing, timeZone: string): { from: number; to: number } {
  if (meeting.startsAt) {
    const from = meeting.startsAt.getTime();
    return { from, to: from + (meeting.durationMinutes ?? DEFAULT_MEETING_MINUTES) * 60_000 };
  }
  return {
    from: zonedInstant(meeting.meetingDate, 0, timeZone).getTime(),
    to: zonedInstant(addDays(meeting.meetingDate, 1), 0, timeZone).getTime(),
  };
}

/** Who is on leave that day or already in a meeting then. Leave wins when both apply. */
export async function checkAvailability(
  ctx: Ctx,
  workspaceId: string,
  query: Omit<AvailabilityQuery, "workspaceId">,
  viewerZone: string,
): Promise<Record<string, Availability>> {
  assertCan(ctx, "meeting:view", { workspaceId });
  const ids = (await activeMembers(workspaceId, query.userIds)).map((member) => member.id);
  const wanted = interval(
    { startsAt: query.startsAt ? new Date(query.startsAt) : null, durationMinutes: query.durationMinutes, meetingDate: query.date },
    viewerZone,
  );
  const [rows, leave] = await Promise.all([
    meetingsAround(workspaceId, ids, query.date, query.excludeMeetingId),
    listLeave(ctx, workspaceId, { userIds: ids, from: query.date, to: query.date }),
  ]);
  const out: Record<string, Availability> = {};
  for (const row of rows) {
    const held = interval(row, row.timeZone ?? viewerZone);
    if (held.from < wanted.to && wanted.from < held.to) out[row.userId] = "busy";
  }
  for (const entry of leave) out[entry.userId] = "leave";
  return out;
}

/** One day in the viewer's zone, one column per person. A meeting running over midnight is cut at the day's edges. */
export async function loadPeopleDay(
  ctx: Ctx,
  workspaceId: string,
  userIds: readonly string[],
  date: string,
  timeZone: string,
): Promise<PersonColumn[]> {
  assertCan(ctx, "meeting:view", { workspaceId });
  const members = await activeMembers(workspaceId, userIds);
  const ids = members.map((member) => member.id);
  const [rows, leave] = await Promise.all([
    meetingsAround(workspaceId, ids, date),
    listLeave(ctx, workspaceId, { userIds: ids, from: date, to: date }),
  ]);
  const minuteOn = (instant: Date) => {
    const parts = zonedParts(instant, timeZone);
    if (parts.date < date) return 0;
    return parts.date > date ? MINUTES_PER_DAY : parts.minute;
  };
  const day = interval({ startsAt: null, durationMinutes: null, meetingDate: date }, timeZone);
  return members.map((member) => {
    const own = rows.filter((row) => row.userId === member.id);
    return {
      ...member,
      onLeave: leave.some((entry) => entry.userId === member.id),
      // An all-day meeting belongs to its stored day, as on the calendar.
      allDay: own.filter((row) => !row.startsAt && row.meetingDate === date).map(({ id, title }) => ({ id, title })),
      blocks: own.flatMap((row) => {
        if (!row.startsAt) return [];
        const held = interval(row, timeZone);
        if (held.from >= day.to || held.to <= day.from) return [];
        return [{ id: row.id, title: row.title, startMinute: minuteOn(new Date(held.from)), endMinute: minuteOn(new Date(held.to)) }];
      }),
    };
  });
}
