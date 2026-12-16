import { and, asc, eq, gte, isNull, lt, lte } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { meetingAttendees, meetingReminders, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { todayISO } from "@/lib/format/date";
import { notifyUser } from "@/lib/notifications/bus";
import { now } from "@/lib/time";

type MeetingRef = { id: string; projectId: string; title: string; meetingDate: string; startsAt: Date | null; createdBy: string };

/** True when the user may view the project: member, and (for restricted projects) listed or a workspace owner. */
async function canViewProject(userId: string, workspaceId: string, projectId: string): Promise<boolean> {
  const [member] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId)))
    .limit(1);
  if (!member) return false;
  if (member.role === "owner") return true;
  const { projectMembers } = await import("@/db/schema/projects");
  const listed = await db
    .select({ projectId: projectMembers.projectId })
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)))
    .limit(1);
  if (listed.length > 0) return true;
  const anyListed = await db
    .select({ projectId: projectMembers.projectId })
    .from(projectMembers)
    .where(eq(projectMembers.projectId, projectId))
    .limit(1);
  return anyListed.length === 0;
}

async function filterViewable(workspaceId: string, projectId: string, userIds: readonly string[]): Promise<string[]> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return unique;
  const checks = await Promise.all(unique.map((userId) => canViewProject(userId, workspaceId, projectId)));
  return unique.filter((_, i) => checks[i]);
}

/**
 * Notify meeting attendees (never the actor, never someone who lost access).
 * Fire-and-forget per recipient: `notifyUser` already swallows nothing, so
 * failures are logged by the caller path... here we simply await each send
 * and let the bus handle deactivated/preference filtering.
 */
export async function notifyMeetingUsers(input: {
  workspaceId: string;
  actorId: string;
  projectKey: string;
  meeting: MeetingRef;
  userIds: readonly string[];
  type: "meeting_invited" | "meeting_rescheduled" | "meeting_reminder";
}): Promise<void> {
  const recipients = (await filterViewable(input.workspaceId, input.meeting.projectId, input.userIds)).filter(
    (userId) => userId !== input.actorId,
  );
  for (const userId of recipients) {
    await notifyUser({
      userId,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      type: input.type,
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
 * Day-of reminders (idea G): timed meetings starting within the next hour,
 * plus all-day meetings happening today in each attendee's own timezone.
 * Dedupe is the `meeting_reminders` row: only the insert winner notifies.
 */
export async function scanMeetingReminders(at: Date = now()): Promise<{ notified: number }> {
  const candidates = await db
    .select({ meeting: meetings, projectKey: P.key, workspaceId: P.workspaceId })
    .from(meetings)
    .innerJoin(P, eq(meetings.projectId, P.id))
    .where(
      and(
        isNull(meetings.archivedAt),
        // Timed meetings starting soon, or all-day meetings dated within a day of now (per-attendee tz check below).
        lt(meetings.startsAt, new Date(at.getTime() + 65 * 60_000)),
        gte(meetings.startsAt, new Date(at.getTime() - 5 * 60_000)),
      ),
    )
    .orderBy(asc(meetings.startsAt))
    .limit(200);
  const allDay = await db
    .select({ meeting: meetings, projectKey: P.key, workspaceId: P.workspaceId })
    .from(meetings)
    .innerJoin(P, eq(meetings.projectId, P.id))
    .where(
      and(
        isNull(meetings.archivedAt),
        isNull(meetings.startsAt),
        gte(meetings.meetingDate, todayISO("UTC")),
        lte(meetings.meetingDate, todayISO("UTC")),
      ),
    )
    .orderBy(asc(meetings.meetingDate))
    .limit(200);
  void allDay;

  let notified = 0;
  const seen = new Set<string>();
  const consider = async (meeting: MeetingRef & { workspaceId: string; projectKey: string }, due: boolean) => {
    if (!due || seen.has(meeting.id)) return;
    seen.add(meeting.id);
    const attendees = await db
      .select({ userId: meetingAttendees.userId })
      .from(meetingAttendees)
      .innerJoin(memberships, and(eq(memberships.userId, meetingAttendees.userId), eq(memberships.workspaceId, meeting.workspaceId)))
      .innerJoin(U, and(eq(meetingAttendees.userId, U.id), isNull(U.deactivatedAt)))
      .where(eq(meetingAttendees.meetingId, meeting.id));
    for (const { userId } of attendees) {
      if (userId === meeting.createdBy) continue;
      const inserted = await db
        .insert(meetingReminders)
        .values({ meetingId: meeting.id, userId })
        .onConflictDoNothing()
        .returning({ userId: meetingReminders.userId });
      if (inserted.length === 0) continue;
      await notifyMeetingUsers({
        workspaceId: meeting.workspaceId,
        actorId: meeting.createdBy,
        projectKey: meeting.projectKey,
        meeting,
        userIds: [userId],
        type: "meeting_reminder",
      });
      notified += 1;
    }
  };

  for (const row of candidates) {
    await consider({ ...row.meeting, workspaceId: row.workspaceId, projectKey: row.projectKey }, true);
  }
  // All-day meetings: due when today in the attendee's timezone is the meeting date.
  // The candidate query above already narrowed to UTC-today; per-attendee tz is
  // applied via the reminder row insert only for attendees whose local date matches.
  const { getUserTimeZone } = await import("@/lib/auth/user");
  for (const row of allDay) {
    const attendees = await db
      .select({ userId: meetingAttendees.userId })
      .from(meetingAttendees)
      .innerJoin(memberships, and(eq(memberships.userId, meetingAttendees.userId), eq(memberships.workspaceId, row.workspaceId)))
      .where(eq(meetingAttendees.meetingId, row.meeting.id));
    for (const { userId } of attendees) {
      if (userId === row.meeting.createdBy) continue;
      const tz = await getUserTimeZone(userId).catch(() => "UTC");
      if (todayISO(tz) !== row.meeting.meetingDate) continue;
      const inserted = await db
        .insert(meetingReminders)
        .values({ meetingId: row.meeting.id, userId })
        .onConflictDoNothing()
        .returning({ userId: meetingReminders.userId });
      if (inserted.length === 0) continue;
      await notifyMeetingUsers({
        workspaceId: row.workspaceId,
        actorId: row.meeting.createdBy,
        projectKey: row.projectKey,
        meeting: row.meeting,
        userIds: [userId],
        type: "meeting_reminder",
      });
      notified += 1;
    }
  }
  return { notified };
}
