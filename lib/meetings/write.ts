import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingActionItems, meetingAttendees, meetingReminders, meetings } from "@/db/schema/meetings";
import { getUserTimeZone } from "@/lib/auth/user";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { createWithin, finishCreate, type StagedTicket } from "@/lib/tickets/create";
import { now } from "@/lib/time";
import {
  assertCanArchiveMeeting,
  assertCanEditMeeting,
  assertNotArchived,
  type MeetingRow,
  meetingById,
  resolveProjectTag,
  validateAssignee,
  validateAttendees,
} from "./access";
import { assertNotCarried } from "./action-items";
import { assertPlaceBookable, mapBookingError, planSchedule } from "./booking";
import { syncAgendaPage } from "./meeting-pages";
import { notifyMeetingUsers } from "./notify";
import { getMeeting } from "./read";
import type { UpdateMeetingInput } from "./schemas";
import { loadRecurrence, updateFollowing } from "./series-write";
import type { MeetingConversionResult, MeetingDetailView, MeetingUpdateResult } from "./types";

export async function updateMeeting(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<UpdateMeetingInput, "workspaceId">,
  opts: { timeZone?: string } = {},
): Promise<MeetingUpdateResult> {
  const { meeting, projectKey: currentKey } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  // `undefined` keeps the tag, `null` clears it, a key re-tags (to a project the caller can see).
  const tag =
    input.projectKey === undefined || input.projectKey === currentKey
      ? undefined
      : await resolveProjectTag(ctx, workspaceId, input.projectKey);
  const projectKey = tag === undefined ? currentKey : (tag?.key ?? null);
  const attendeeIds = input.attendeeIds !== undefined ? await validateAttendees(workspaceId, input.attendeeIds) : null;
  const expected = input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : null;
  let addedAttendees: string[] = [];
  let nextDate: string | undefined;
  let rescheduled = false;
  const recurrence = meeting.recurrenceId ? await loadRecurrence(meeting.recurrenceId) : null;
  // A series keeps its creator's zone, whoever edits it.
  const zone = recurrence?.timeZone ?? opts.timeZone ?? "UTC";
  let renameAgenda = true;
  // Only needed when a meeting made before places existed takes its first one.
  const creatorZone = meeting.timeZone ?? (await getUserTimeZone(meeting.createdBy));
  const write = db.transaction(async (tx) => {
    // Lock the row so the checks and the write are one step: two editors cannot both pass them.
    const [locked] = await tx.select().from(meetings).where(eq(meetings.id, meeting.id)).limit(1).for("update");
    if (!locked) throw new NotFoundError({ key: "meetings.notFound" });
    // Millisecond precision: the marker round-trips through a JS Date.
    if (expected && locked.updatedAt.getTime() !== expected.getTime()) {
      throw new ConflictError({ key: "meetings.conflict" });
    }
    const schedule = planSchedule(ctx, locked, input, zone);
    const following = input.seriesScope === "following" && locked.recurrenceId !== null;
    if (schedule.claims && !following) await assertPlaceBookable(workspaceId, schedule.claims);
    nextDate = schedule.patch.meetingDate;
    rescheduled = schedule.rescheduled;
    const patch: Partial<MeetingRow> = { ...schedule.patch };
    if (schedule.claims && !locked.timeZone) patch.timeZone = creatorZone;
    if (input.title !== undefined) patch.title = input.title.trim();
    if (input.videoUrl !== undefined) patch.videoUrl = input.videoUrl;
    if (input.kind !== undefined) patch.kind = input.kind;
    if (tag !== undefined) patch.projectId = tag?.id ?? null;
    if (input.outcomes !== undefined) patch.outcomes = input.outcomes?.trim() ? input.outcomes : null;
    let attendeesChanged = false;
    let added: string[] = [];
    let removed: string[] = [];
    if (attendeeIds !== null) {
      // Apply the difference rather than delete-and-reinsert everyone.
      const current = (
        await tx.select({ userId: meetingAttendees.userId }).from(meetingAttendees).where(eq(meetingAttendees.meetingId, meeting.id))
      ).map((r) => r.userId);
      added = attendeeIds.filter((id) => !current.includes(id));
      removed = current.filter((id) => !attendeeIds.includes(id));
      if (removed.length > 0) {
        await tx.delete(meetingAttendees).where(and(eq(meetingAttendees.meetingId, meeting.id), inArray(meetingAttendees.userId, removed)));
      }
      if (added.length > 0) {
        await tx
          .insert(meetingAttendees)
          .values(added.map((userId) => ({ meetingId: meeting.id, userId })))
          .onConflictDoNothing();
      }
      attendeesChanged = added.length > 0 || removed.length > 0;
      addedAttendees = added;
    }
    if (following) {
      // Writes the edited occurrence too, together with the later ones.
      const result = await updateFollowing(tx, ctx, { anchor: locked, schedule, patch, added, removed, timeZone: zone, creatorZone });
      rescheduled = result.rescheduled;
      renameAgenda = result.coversAgenda;
    } else if (Object.keys(patch).length > 0 || attendeesChanged) {
      // An attendee-only change never touches the meetings row, so the marker is bumped explicitly.
      await tx
        .update(meetings)
        .set({ ...patch, updatedAt: sql`now()` })
        .where(eq(meetings.id, meeting.id));
    }
    // A new time deserves a new day-of reminder: forget the ones already sent for the old slot.
    if (rescheduled && !following) await tx.delete(meetingReminders).where(eq(meetingReminders.meetingId, meeting.id));
  });
  await write.catch(mapBookingError);
  // A series shares one agenda page: it has no date line, and one occurrence's title does not rename it.
  if (recurrence && input.seriesScope !== "following") renameAgenda = false;
  const agendaChanges = {
    title: renameAgenda ? input.title?.trim() : undefined,
    meetingDate: recurrence ? undefined : nextDate,
  };
  const agendaSynced =
    agendaChanges.title !== undefined || agendaChanges.meetingDate !== undefined
      ? await syncAgendaPage(ctx, workspaceId, meeting, agendaChanges)
      : true;
  const fresh = await getMeeting(ctx, workspaceId, meeting.id);
  if (addedAttendees.length > 0) {
    await notifyMeetingUsers({
      workspaceId,
      actorId: ctx.userId,
      projectKey,
      meeting: {
        id: fresh.id,
        title: fresh.title,
        meetingDate: fresh.meetingDate,
        startsAt: fresh.startsAt ? new Date(fresh.startsAt) : null,
        createdBy: meeting.createdBy,
      },
      userIds: addedAttendees,
      type: "meeting_invited",
    }).catch((error) => logger.warn({ err: error, meetingId: meeting.id }, "meetings: invite notify failed"));
  }
  if (rescheduled) {
    await notifyMeetingUsers({
      workspaceId,
      actorId: ctx.userId,
      projectKey,
      meeting: {
        id: fresh.id,
        title: fresh.title,
        meetingDate: fresh.meetingDate,
        startsAt: fresh.startsAt ? new Date(fresh.startsAt) : null,
        createdBy: meeting.createdBy,
      },
      // Newly invited attendees already got the invite with the new time.
      userIds: fresh.attendees.map((a) => a.id).filter((id) => !addedAttendees.includes(id)),
      type: "meeting_rescheduled",
    }).catch((error) => logger.warn({ err: error, meetingId: meeting.id }, "meetings: reschedule notify failed"));
  }
  return { ...fresh, agendaSynced };
}

/** Archive one meeting, or (`seriesScope: "following"`) cancel an occurrence and all later ones. */
export async function archiveMeeting(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; seriesScope?: "this" | "following" },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanArchiveMeeting(ctx, workspaceId, meeting);
  const stamp = { archivedAt: now(), archivedBy: ctx.userId };
  if (input.seriesScope === "following" && meeting.recurrenceId && meeting.occurrenceDate) {
    // Every occurrence of a series has the same creator, so the gate above covers them all.
    await db
      .update(meetings)
      .set(stamp)
      .where(
        and(
          eq(meetings.workspaceId, workspaceId),
          eq(meetings.recurrenceId, meeting.recurrenceId),
          gte(meetings.occurrenceDate, meeting.occurrenceDate),
          isNull(meetings.archivedAt),
        ),
      );
  } else if (!meeting.archivedAt) {
    await db.update(meetings).set(stamp).where(eq(meetings.id, meeting.id));
  }
  return getMeeting(ctx, workspaceId, meeting.id);
}

/** Restore an archived meeting (idea I). Same gate as archive. */
export async function restoreMeeting(ctx: Ctx, workspaceId: string, input: { meetingId: string }): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanArchiveMeeting(ctx, workspaceId, meeting);
  if (meeting.archivedAt) {
    // Restoring takes the place again, so it is checked like a new booking.
    if (meeting.placeId) await assertPlaceBookable(workspaceId, meeting.placeId);
    await db.update(meetings).set({ archivedAt: null, archivedBy: null }).where(eq(meetings.id, meeting.id)).catch(mapBookingError);
  }
  return getMeeting(ctx, workspaceId, meeting.id);
}

/**
 * One-click conversion: create the ticket and stamp the item. The target is the
 * meeting's project tag; an untagged meeting needs `projectKey` from the caller
 * (`meetings.projectRequired` otherwise). The item row is locked (SELECT ... FOR UPDATE) and the ticket is
 * inserted inside that same transaction, so the ticket and the stamp commit
 * together or not at all: a crash or a failed stamp can no longer leave an
 * unlinked ticket behind (and a retry can no longer create a second one).
 * Concurrent double-submits serialize on the row lock: the second caller
 * unblocks only after the first stamps ticketId and returns the same ticket.
 * Template subtasks, the read-back and automations need the committed row, so
 * they run after the commit; their failure never un-does the conversion.
 * The item's assignee/due date carry onto the ticket (idea E); an assignee who
 * is no longer eligible converts unassigned and is reported via `assigneeDropped`.
 */
export async function createTicketFromActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string; projectKey?: string },
): Promise<MeetingConversionResult> {
  const { meeting, projectKey: tagKey } = await meetingById(ctx, workspaceId, input.meetingId);
  assertNotArchived(meeting);
  // The tag wins when there is one; otherwise the caller must choose a project.
  const projectKey = tagKey ?? input.projectKey;
  if (!projectKey) throw new ValidationError({ key: "meetings.projectRequired" }, { projectKey: "required" });
  const staged: { ticket?: StagedTicket; assigneeDropped?: boolean } = {};
  await db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(meetingActionItems)
      .where(and(eq(meetingActionItems.id, input.actionItemId), eq(meetingActionItems.meetingId, meeting.id)))
      .limit(1)
      .for("update");
    if (!item) throw new NotFoundError({ key: "meetings.actionItemNotFound" });
    if (item.ticketId) return;
    await assertNotCarried(tx, item.id);
    let assigneeId = item.assigneeId;
    if (assigneeId) {
      try {
        await validateAssignee(tx, workspaceId, assigneeId);
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        assigneeId = null;
        staged.assigneeDropped = true;
      }
    }
    staged.ticket = await createWithin(
      tx,
      ctx,
      workspaceId,
      {
        projectKey,
        title: item.label,
        ...(assigneeId ? { assigneeId } : {}),
        ...(item.dueDate ? { dueDate: item.dueDate } : {}),
      },
      { createdFromMeeting: meeting.id },
    );
    await tx.update(meetingActionItems).set({ ticketId: staged.ticket.id }).where(eq(meetingActionItems.id, item.id));
  });
  if (staged.ticket) {
    try {
      await finishCreate(ctx, workspaceId, staged.ticket);
    } catch (error) {
      // The ticket exists and is linked; a failing automation must not make the conversion look failed.
      logger.warn({ err: error, meetingId: meeting.id }, "meetings: post-create steps failed after conversion");
    }
  }
  const detail = await getMeeting(ctx, workspaceId, meeting.id);
  return staged.assigneeDropped ? { ...detail, assigneeDropped: true } : detail;
}
