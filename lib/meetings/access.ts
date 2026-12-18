import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan, isProjectLead } from "@/lib/permissions/can";

export type MeetingRow = typeof meetings.$inferSelect;

export async function meetingById(ctx: Ctx, workspaceId: string, meetingId: string) {
  const [row] = await db
    .select({ meeting: meetings, projectKey: P.key })
    .from(meetings)
    .innerJoin(P, eq(meetings.projectId, P.id))
    .where(and(eq(meetings.id, meetingId), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "meetings.notFound" });
  assertCan(ctx, "issue:view", { workspaceId, projectId: row.meeting.projectId });
  return row;
}

/**
 * The one place that decides who may change a meeting (title, date, attendees,
 * outcomes, action items, agenda relink). Today that is anyone who can edit
 * issues in the meeting's project. Archiving has its own, stricter gate
 * (`assertCanArchiveMeeting`); any further edit rule (reschedule, defect R8)
 * belongs here, so every write path tightens together.
 */
export function assertCanEditMeeting(ctx: Ctx, workspaceId: string, meeting: Pick<MeetingRow, "projectId">): void {
  assertCan(ctx, "issue:edit", { workspaceId, projectId: meeting.projectId });
}

/** Archived meetings are read-only history: writes are refused until restored (idea I). */
export function assertNotArchived(meeting: Pick<MeetingRow, "archivedAt">): void {
  if (meeting.archivedAt) throw new ValidationError({ key: "meetings.archived" }, { meeting: "archived" });
}

/** Archive/restore: only the creator, a project lead, or a workspace owner (implicit lead). */
export function assertCanArchiveMeeting(ctx: Ctx, workspaceId: string, meeting: MeetingRow): void {
  if (meeting.createdBy === ctx.userId || isProjectLead(ctx, workspaceId, meeting.projectId)) return;
  // Same not-found/forbidden split as assertCan for non-members.
  assertCan(ctx, "issue:view", { workspaceId, projectId: meeting.projectId });
  throw new ForbiddenError("Forbidden");
}

/** Derive the stored meeting day from a timed start in the creator's timezone (idea F, option 1). */
export function dateInTimeZone(instantIso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instantIso));
}

/**
 * The stored meeting day. A timed start always wins: `meeting_date` is derived
 * from it in the caller's zone, so the day and the instant can never disagree
 * (the edit form sends the old date next to a changed start time). An all-day
 * meeting needs an explicit date.
 */
export function resolveMeetingDate(input: { meetingDate?: string; startsAt?: string | null }, timeZone: string): string | undefined {
  if (input.startsAt) return dateInTimeZone(input.startsAt, timeZone);
  return input.meetingDate;
}

export async function validateAttendees(workspaceId: string, attendeeIds: readonly string[]): Promise<string[]> {
  const unique = [...new Set(attendeeIds)];
  if (unique.length === 0) return unique;
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.workspaceId, workspaceId), inArray(memberships.userId, unique)));
  if (rows.length !== unique.length) {
    throw new ValidationError({ key: "meetings.attendeesInvalid" }, { attendeeIds: "invalid" });
  }
  return unique;
}
