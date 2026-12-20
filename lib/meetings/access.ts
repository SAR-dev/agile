import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { memberships } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { validateRefs } from "@/lib/issues/validate";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan, isOwnerIn } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";

export type MeetingRow = typeof meetings.$inferSelect;

/** The optional project tag of a meeting, as shown next to it (display only, never an access boundary). */
export type MeetingProjectTag = { projectKey: string | null; projectName: string | null };

type AssigneeTx = Parameters<typeof validateRefs>[0];

/**
 * Loads a meeting by id inside one workspace. The project is only joined for its key and
 * name: meetings are workspace-level, so access is `meeting:view` with no project passed.
 */
export async function meetingById(
  ctx: Ctx,
  workspaceId: string,
  meetingId: string,
): Promise<{ meeting: MeetingRow } & MeetingProjectTag> {
  const [row] = await db
    .select({ meeting: meetings, projectKey: P.key, projectName: P.name })
    .from(meetings)
    .leftJoin(P, eq(meetings.projectId, P.id))
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "meetings.notFound" });
  assertCan(ctx, "meeting:view", { workspaceId });
  return { meeting: row.meeting, projectKey: row.projectKey, projectName: row.projectName };
}

/**
 * The one place that decides who may change a meeting (title, date, attendees,
 * outcomes, action items, agenda relink, files): any workspace member. Archiving
 * has its own, stricter gate (`assertCanArchiveMeeting`); any further edit rule
 * (reschedule, defect R8) belongs here, so every write path tightens together.
 */
export function assertCanEditMeeting(ctx: Ctx, workspaceId: string): void {
  assertCan(ctx, "meeting:edit", { workspaceId });
}

/** Archived meetings are read-only history: writes are refused until restored (idea I). */
export function assertNotArchived(meeting: Pick<MeetingRow, "archivedAt">): void {
  if (meeting.archivedAt) throw new ValidationError({ key: "meetings.archived" }, { meeting: "archived" });
}

/**
 * The project a meeting is tagged with, or null for none. The tag must name a project the caller can
 * see (so a restricted project cannot be tagged by someone who cannot open it); it grants nothing.
 */
export async function resolveProjectTag(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string | null | undefined,
): Promise<{ id: string; key: string; name: string } | null> {
  if (!projectKey) return null;
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "issue:view", { workspaceId, projectId: project.id });
  return { id: project.id, key: project.key, name: project.name };
}

/** Whether the viewer may archive or restore a meeting: its creator or a workspace owner. */
export function canArchiveMeeting(ctx: Ctx, workspaceId: string, meeting: Pick<MeetingRow, "createdBy">): boolean {
  return meeting.createdBy === ctx.userId || isOwnerIn(ctx, workspaceId);
}

/** Archive/restore: only the creator or the workspace owner. */
export function assertCanArchiveMeeting(ctx: Ctx, workspaceId: string, meeting: Pick<MeetingRow, "createdBy">): void {
  // Same not-found/forbidden split as assertCan for non-members.
  assertCan(ctx, "meeting:view", { workspaceId });
  if (!canArchiveMeeting(ctx, workspaceId, meeting)) throw new ForbiddenError("Forbidden");
}

/** An action item's assignee must be a workspace member; no project is involved. */
export async function validateAssignee(tx: AssigneeTx, workspaceId: string, assigneeId: string): Promise<void> {
  await validateRefs(tx, { assigneeId }, "", workspaceId);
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
