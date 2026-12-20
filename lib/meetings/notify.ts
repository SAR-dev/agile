import { and, asc, eq, gte, isNull, lt, lte } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { meetingAttendees, meetingReminders, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { getUserTimeZone } from "@/lib/auth/user";
import { addDaysISO } from "@/lib/feeds/ical";
import { logger } from "@/lib/logger";
import { notifyUser } from "@/lib/notifications/bus";
import { can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { now } from "@/lib/time";

type MeetingRef = { id: string; projectId: string; title: string; meetingDate: string; startsAt: Date | null; createdBy: string };
type ReminderMeeting = MeetingRef & { workspaceId: string; projectKey: string };

/** Local hour (24h) from which an all-day meeting's reminder goes out, in the attendee's own timezone. */
const ALL_DAY_REMINDER_HOUR = 8;
/** Timed meetings are reminded when they start within the next hour; the window is a little wider than the hourly cadence so no start falls between two scans. */
const SOON_MINUTES = 65;
const GRACE_MINUTES = 5;
const SCAN_LIMIT = 200;
/** Invites and reschedules for the same meeting within this window fold into one unread inbox row. */
const COALESCE_WINDOW_MINUTES = 10;

/** The attendee's calendar day and hour at `at` in `timeZone`. */
function localDayAndHour(at: Date, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/**
 * Who may be told about a meeting: the same project-visibility rule every other
 * surface uses (`can` over the recipient's own context), so a restricted
 * project's meetings never reach someone who cannot open the project.
 */
async function filterViewable(workspaceId: string, projectId: string, userIds: readonly string[]): Promise<string[]> {
  const unique = [...new Set(userIds)];
  const checks = await Promise.all(
    unique.map(async (userId) => {
      const ctx = await loadCtxForUser(userId, workspaceId);
      return can(ctx, "issue:view", { workspaceId, projectId });
    }),
  );
  return unique.filter((_, i) => checks[i]);
}

/**
 * Notify meeting attendees. Invites and reschedules never go to the actor and
 * never to someone who cannot view the project; a day-of reminder goes to every
 * attendee, the organiser included (the "actor" there is only the organiser the
 * notification row needs). Preferences and deactivated accounts are handled by
 * `notifyUser`.
 */
export async function notifyMeetingUsers(input: {
  workspaceId: string;
  actorId: string;
  projectKey: string;
  meeting: MeetingRef;
  userIds: readonly string[];
  type: "meeting_invited" | "meeting_rescheduled" | "meeting_reminder";
}): Promise<void> {
  const viewable = await filterViewable(input.workspaceId, input.meeting.projectId, input.userIds);
  const recipients = input.type === "meeting_reminder" ? viewable : viewable.filter((userId) => userId !== input.actorId);
  for (const userId of recipients) {
    await notifyUser({
      userId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      type: input.type,
      // A burst of edits to one meeting stays one unread inbox row per person (reminders are once per slot already).
      coalesce: input.type === "meeting_reminder" ? undefined : { key: "meetingId", windowMinutes: COALESCE_WINDOW_MINUTES },
      payload: {
        meetingId: input.meeting.id,
        projectKey: input.projectKey,
        meetingTitle: input.meeting.title,
        meetingDate: input.meeting.meetingDate,
        startsAt: input.meeting.startsAt?.toISOString() ?? null,
      },
    });
  }
}

/**
 * Send one reminder to one attendee. The `meeting_reminders` row is the dedupe:
 * only the insert winner notifies. If the send fails the row is removed again,
 * so the next scan retries instead of silently losing the reminder.
 */
async function remindOnce(meeting: ReminderMeeting, userId: string): Promise<boolean> {
  const inserted = await db
    .insert(meetingReminders)
    .values({ meetingId: meeting.id, userId })
    .onConflictDoNothing()
    .returning({ userId: meetingReminders.userId });
  if (inserted.length === 0) return false;
  try {
    await notifyMeetingUsers({
      workspaceId: meeting.workspaceId,
      actorId: meeting.createdBy,
      projectKey: meeting.projectKey,
      meeting,
      userIds: [userId],
      type: "meeting_reminder",
    });
    return true;
  } catch (error) {
    logger.warn({ err: error, meetingId: meeting.id, userId }, "meetings: reminder send failed, will retry");
    await db
      .delete(meetingReminders)
      .where(and(eq(meetingReminders.meetingId, meeting.id), eq(meetingReminders.userId, userId)))
      .catch(() => undefined);
    return false;
  }
}

async function activeAttendees(meeting: ReminderMeeting): Promise<string[]> {
  const rows = await db
    .select({ userId: meetingAttendees.userId })
    .from(meetingAttendees)
    .innerJoin(memberships, and(eq(memberships.userId, meetingAttendees.userId), eq(memberships.workspaceId, meeting.workspaceId)))
    .innerJoin(U, and(eq(meetingAttendees.userId, U.id), isNull(U.deactivatedAt)))
    .where(eq(meetingAttendees.meetingId, meeting.id));
  return rows.map((row) => row.userId);
}

/**
 * Day-of reminders (idea G), run hourly by the worker:
 * - timed meetings starting within the next hour, and
 * - all-day meetings, once it is {@link ALL_DAY_REMINDER_HOUR}:00 or later on the
 *   meeting's day in each attendee's own timezone.
 * Archived meetings are skipped; `meeting_reminders` guarantees one reminder per
 * (meeting, attendee), and a reschedule clears it so the new slot is reminded again.
 */
export async function scanMeetingReminders(at: Date = now()): Promise<{ notified: number }> {
  const soon = await db
    .select({ meeting: meetings, projectKey: P.key, workspaceId: P.workspaceId, projectId: P.id })
    .from(meetings)
    .innerJoin(P, eq(meetings.projectId, P.id))
    .where(
      and(
        isNull(meetings.archivedAt),
        gte(meetings.startsAt, new Date(at.getTime() - GRACE_MINUTES * 60_000)),
        lt(meetings.startsAt, new Date(at.getTime() + SOON_MINUTES * 60_000)),
      ),
    )
    .orderBy(asc(meetings.startsAt))
    .limit(SCAN_LIMIT);

  // Every timezone's "today" lies within a day of the UTC date, so this window
  // is a superset; the per-attendee local check below decides who is due.
  const utcDay = at.toISOString().slice(0, 10);
  const allDay = await db
    .select({ meeting: meetings, projectKey: P.key, workspaceId: P.workspaceId, projectId: P.id })
    .from(meetings)
    .innerJoin(P, eq(meetings.projectId, P.id))
    .where(
      and(
        isNull(meetings.archivedAt),
        isNull(meetings.startsAt),
        gte(meetings.meetingDate, addDaysISO(utcDay, -1)),
        lte(meetings.meetingDate, addDaysISO(utcDay, 1)),
      ),
    )
    .orderBy(asc(meetings.meetingDate))
    .limit(SCAN_LIMIT);

  let notified = 0;
  for (const row of soon) {
    const meeting: ReminderMeeting = { ...row.meeting, projectId: row.projectId, workspaceId: row.workspaceId, projectKey: row.projectKey };
    for (const userId of await activeAttendees(meeting)) {
      if (await remindOnce(meeting, userId)) notified += 1;
    }
  }
  for (const row of allDay) {
    const meeting: ReminderMeeting = { ...row.meeting, projectId: row.projectId, workspaceId: row.workspaceId, projectKey: row.projectKey };
    for (const userId of await activeAttendees(meeting)) {
      const timeZone = await getUserTimeZone(userId).catch(() => "UTC");
      const local = localDayAndHour(at, timeZone);
      if (local.date !== meeting.meetingDate || local.hour < ALL_DAY_REMINDER_HOUR) continue;
      if (await remindOnce(meeting, userId)) notified += 1;
    }
  }
  return { notified };
}
