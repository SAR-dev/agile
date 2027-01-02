import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { pageVersions } from "@/db/schema/wiki";
import { isUniqueViolation } from "@/lib/db/unique";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { emitWebhookEvent } from "@/lib/webhooks/emit";
import { publish } from "@/lib/wiki/drafts";
import { archivePage, createPage, renamePage } from "@/lib/wiki/pages";
import {
  assertCanEditMeeting,
  assertNotArchived,
  type MeetingRow,
  meetingById,
  resolveMeetingDate,
  resolveProjectTag,
  validateAttendees,
} from "./access";
import { agendaMissing, agendaSkeleton, loadAgendaRows, seriesAgendaSkeleton } from "./agenda";
import { assertPlaceBookable, assertPlaceFree, assertSeriesFree, mapBookingError } from "./booking";
import { carryOverActionItems } from "./carry-over";
import { notifyMeetingUsers } from "./notify";
import { getMeeting } from "./read";
import type { CreateMeetingInput } from "./schemas";
import { followUpAgenda, nextLink } from "./series";
import { insertRecurrence, planOccurrences } from "./series-write";
import type { MeetingDetailView } from "./types";

export async function createMeeting(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<CreateMeetingInput, "workspaceId">,
  locale = "en",
  /** Seams for tests: the read-back can be replaced to prove a failing read never rolls back a committed meeting. `timeZone` derives `meetingDate` from a timed start. */
  deps: { readBack?: typeof getMeeting; timeZone?: string } = {},
): Promise<MeetingDetailView> {
  assertCanEditMeeting(ctx, workspaceId);
  // The optional tag must name a project the creator can see; it is never an access boundary.
  const project = await resolveProjectTag(ctx, workspaceId, input.projectKey);
  const title = input.title.trim();
  const timeZone = deps.timeZone ?? "UTC";
  const meetingDate = resolveMeetingDate(input, timeZone);
  if (!meetingDate) throw new ValidationError({ key: "meetings.dateRequired" }, { meetingDate: "required" });
  const attendeeIds = await validateAttendees(workspaceId, input.attendeeIds);
  // "Create next": the source must be a live meeting of this workspace without a follow-up yet.
  const source = input.previousMeetingId ? (await meetingById(ctx, workspaceId, input.previousMeetingId)).meeting : null;
  if (source) {
    assertNotArchived(source);
    if (await nextLink(workspaceId, source.id)) throw new ConflictError({ key: "meetings.nextExists" });
  }
  // A series is its own chain: it neither follows another meeting nor grows one.
  if (source && (input.repeat || source.recurrenceId)) throw new ValidationError({ key: "meetings.seriesNoFollowUp" });
  const startsAt = input.startsAt ? new Date(input.startsAt) : null;
  const occurrences = input.repeat ? planOccurrences(input.repeat, meetingDate, startsAt, timeZone) : [{ date: meetingDate, startsAt }];
  // Checked before the agenda page is created, so a refused booking leaves nothing behind.
  if (input.placeId) {
    await assertPlaceBookable(workspaceId, input.placeId);
    const durationMinutes = input.durationMinutes ?? null;
    if (input.repeat) {
      const slots = occurrences.map((slot) => ({ ...slot, durationMinutes }));
      await assertSeriesFree(workspaceId, input.placeId, slots, timeZone);
    } else {
      await assertPlaceFree(workspaceId, {
        placeId: input.placeId,
        startsAt: input.startsAt ?? null,
        durationMinutes,
        meetingDate,
        timeZone,
      });
    }
  }
  const page = await createPage(ctx, workspaceId, input.spaceKey, { title, parentId: null });
  let row: MeetingRow;
  try {
    await publish(ctx, workspaceId, input.spaceKey, page.id, {
      title,
      contentJson: (source
        ? await followUpAgenda(ctx, workspaceId, source, { spaceKey: input.spaceKey, meetingDate, locale })
        : input.repeat
          ? seriesAgendaSkeleton(meetingDate, locale)
          : agendaSkeleton(meetingDate, locale)) as never,
      message: null,
      baseVersionId: null,
      force: false,
    });
    row = await db.transaction(async (tx) => {
      const recurrenceId = input.repeat ? await insertRecurrence(tx, workspaceId, input.repeat, timeZone) : null;
      const inserted = await tx
        .insert(meetings)
        .values(
          occurrences.map((slot) => ({
            workspaceId,
            projectId: project?.id ?? null,
            agendaPageId: page.id,
            seriesId: source ? (source.seriesId ?? source.id) : null,
            previousMeetingId: source?.id ?? null,
            recurrenceId,
            occurrenceDate: recurrenceId ? slot.date : null,
            title,
            meetingDate: slot.date,
            startsAt: slot.startsAt,
            durationMinutes: input.durationMinutes ?? null,
            location: !input.placeId && input.location?.trim() ? input.location.trim() : null,
            placeId: input.placeId ?? null,
            timeZone,
            videoUrl: input.videoUrl ?? null,
            kind: input.kind ?? "other",
            createdBy: ctx.userId,
          })),
        )
        .returning();
      // The first occurrence stands for the series: it is returned, announced and invited to.
      const first = inserted.find((item) => item.meetingDate === meetingDate);
      if (!first) throw new ValidationError({ key: "meetings.createFailed" });
      if (attendeeIds.length > 0) {
        await tx.insert(meetingAttendees).values(inserted.flatMap((item) => attendeeIds.map((userId) => ({ meetingId: item.id, userId }))));
      }
      if (source) await carryOverActionItems(tx, workspaceId, source.id, first.id);
      return first;
    });
  } catch (error) {
    // Nothing committed: don't leave the agenda page behind.
    await archivePage(ctx, workspaceId, input.spaceKey, page.id).catch(() => undefined);
    // Two people creating the follow-up at once: the unique column lets only one through.
    if (source && isUniqueViolation(error)) throw new ConflictError({ key: "meetings.nextExists" });
    mapBookingError(error);
  }
  // Post-commit side effects: webhook + attendee invites. Failures here must
  // never un-create the meeting, so they are logged, not thrown.
  await emitWebhookEvent(workspaceId, "meeting.created", {
    meetingId: row.id,
    projectKey: project?.key ?? null,
    title: row.title,
    meetingDate: row.meetingDate,
    startsAt: row.startsAt?.toISOString() ?? null,
    kind: row.kind,
    agendaPageId: row.agendaPageId,
  }).catch(() => undefined);
  if (attendeeIds.length > 0) {
    await notifyMeetingUsers({
      workspaceId,
      actorId: ctx.userId,
      projectKey: project?.key ?? null,
      meeting: row,
      userIds: attendeeIds,
      type: "meeting_invited",
    }).catch((error) => logger.warn({ err: error, meetingId: row.id }, "meetings: invite notify failed"));
  }
  // Read back outside the rollback scope: the meeting now exists, so a failing
  // read must never archive the agenda page it points at.
  return (deps.readBack ?? getMeeting)(ctx, workspaceId, row.id);
}

/**
 * Keep the agenda page in step with meeting renames / date changes, best
 * effort: only when the caller can edit the page, and only the mechanical
 * bits (page title; the skeleton's leading date paragraph when untouched).
 * User-edited agenda content beyond that is never overwritten.
 *
 * Returns false when a rename or date update was attempted and failed (for
 * example the caller cannot edit the page), so the caller can tell the user
 * the page is out of step. Leaving an edited date paragraph alone, or having
 * no live agenda to update, is not a failure.
 */
export async function syncAgendaPage(
  ctx: Ctx,
  workspaceId: string,
  meeting: MeetingRow,
  changes: { title?: string; meetingDate?: string },
): Promise<boolean> {
  const agendaRows = await loadAgendaRows([meeting.agendaPageId]);
  const row = agendaRows.get(meeting.agendaPageId);
  if (!row || agendaMissing(row)) return true;
  let synced = true;
  const failed = (error: unknown) => {
    synced = false;
    // Missing access is the expected reason; anything else is worth a log line.
    if (!(error instanceof ForbiddenError || error instanceof NotFoundError)) {
      logger.warn({ err: error, meetingId: meeting.id }, "meetings: agenda page sync failed");
    }
  };
  try {
    if (changes.title !== undefined && changes.title !== row.title) {
      await renamePage(ctx, workspaceId, row.spaceKey, row.pageId, changes.title);
    }
  } catch (error) {
    // The meeting title still updates; the page keeps its old title.
    failed(error);
  }
  if (changes.meetingDate !== undefined && changes.meetingDate !== meeting.meetingDate) {
    try {
      const [latest] = await db
        .select({ id: pageVersions.id, contentJson: pageVersions.contentJson })
        .from(pageVersions)
        .where(eq(pageVersions.pageId, row.pageId))
        .orderBy(desc(pageVersions.versionNumber))
        .limit(1);
      const doc = latest?.contentJson as { content?: Record<string, unknown>[] } | undefined;
      const first = doc?.content?.[0];
      const firstText =
        first?.type === "paragraph" && Array.isArray(first.content)
          ? (first.content as { text?: unknown }[]).map((n) => (typeof n.text === "string" ? n.text : "")).join("")
          : null;
      if (latest && firstText === meeting.meetingDate) {
        const nextDoc = {
          ...doc,
          content: doc?.content?.map((block, i) =>
            i === 0 ? { ...block, content: [{ type: "text", text: changes.meetingDate }] } : block,
          ),
        };
        await publish(ctx, workspaceId, row.spaceKey, row.pageId, {
          title: changes.title ?? meeting.title,
          contentJson: nextDoc as never,
          baseVersionId: latest.id,
        });
      }
    } catch (error) {
      // Best effort only (see above).
      failed(error);
    }
  }
  return synced;
}

/**
 * Recreate a missing/archived agenda page for a meeting (in the chosen space)
 * and relink the meeting to it. Refused while a live agenda page exists, so a
 * restricted-but-present page can never be silently forked.
 */
export async function recreateAgendaPage(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; spaceKey: string },
  locale = "en",
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  const agendaRows = await loadAgendaRows([meeting.agendaPageId]);
  if (!agendaMissing(agendaRows.get(meeting.agendaPageId))) {
    throw new ValidationError({ key: "meetings.agendaExists" }, { agenda: "exists" });
  }
  const page = await createPage(ctx, workspaceId, input.spaceKey, { title: meeting.title, parentId: null });
  try {
    await publish(ctx, workspaceId, input.spaceKey, page.id, {
      title: meeting.title,
      contentJson: (meeting.recurrenceId
        ? seriesAgendaSkeleton(meeting.meetingDate, locale)
        : agendaSkeleton(meeting.meetingDate, locale)) as never,
      message: null,
      baseVersionId: null,
      force: false,
    });
    // Relink only if the meeting still points at the agenda we saw as missing, so two
    // concurrent recreations cannot both win and fork the agenda.
    const relinked = await db
      .update(meetings)
      .set({ agendaPageId: page.id })
      // All occurrences of a series share one agenda page, so they are relinked together.
      .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.agendaPageId, meeting.agendaPageId)))
      .returning({ id: meetings.id });
    if (relinked.length === 0) {
      throw new ConflictError({ key: "meetings.agendaRecreated" });
    }
  } catch (error) {
    await archivePage(ctx, workspaceId, input.spaceKey, page.id).catch(() => undefined);
    throw error;
  }
  return getMeeting(ctx, workspaceId, meeting.id);
}
