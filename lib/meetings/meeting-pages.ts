import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { pageVersions } from "@/db/schema/wiki";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { emitWebhookEvent } from "@/lib/webhooks/emit";
import { publish } from "@/lib/wiki/drafts";
import { archivePage, createPage, renamePage } from "@/lib/wiki/pages";
import { assertCanEditMeeting, assertNotArchived, type MeetingRow, meetingById, resolveMeetingDate, validateAttendees } from "./access";
import { agendaMissing, agendaSkeleton, loadAgendaRows } from "./agenda";
import { notifyMeetingUsers } from "./notify";
import { getMeeting } from "./read";
import type { CreateMeetingInput } from "./schemas";
import type { MeetingDetailView } from "./types";

export async function createMeeting(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<CreateMeetingInput, "workspaceId">,
  locale = "en",
  /** Seams for tests: the read-back can be replaced to prove a failing read never rolls back a committed meeting. `timeZone` derives `meetingDate` from a timed start. */
  deps: { readBack?: typeof getMeeting; timeZone?: string } = {},
): Promise<MeetingDetailView> {
  const project = await projectService.getScoped(ctx, workspaceId, input.projectKey);
  assertCan(ctx, "issue:create", { workspaceId, projectId: project.id });
  const title = input.title.trim();
  const timeZone = deps.timeZone ?? "UTC";
  const meetingDate = resolveMeetingDate(input, timeZone);
  if (!meetingDate) throw new ValidationError({ key: "meetings.dateRequired" }, { meetingDate: "required" });
  const attendeeIds = await validateAttendees(workspaceId, input.attendeeIds);
  const page = await createPage(ctx, workspaceId, input.spaceKey, { title, parentId: null });
  let row: MeetingRow;
  try {
    await publish(ctx, workspaceId, input.spaceKey, page.id, {
      title,
      contentJson: agendaSkeleton(meetingDate, locale) as never,
      message: null,
      baseVersionId: null,
      force: false,
    });
    row = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(meetings)
        .values({
          workspaceId,
          projectId: project.id,
          agendaPageId: page.id,
          title,
          meetingDate,
          startsAt: input.startsAt ? new Date(input.startsAt) : null,
          durationMinutes: input.durationMinutes ?? null,
          location: input.location?.trim() ? input.location.trim() : null,
          videoUrl: input.videoUrl ?? null,
          kind: input.kind ?? "other",
          createdBy: ctx.userId,
        })
        .returning();
      if (!inserted) throw new ValidationError({ key: "meetings.createFailed" });
      if (attendeeIds.length > 0) {
        await tx.insert(meetingAttendees).values(attendeeIds.map((userId) => ({ meetingId: inserted.id, userId })));
      }
      return inserted;
    });
  } catch (error) {
    // Nothing committed: don't leave the agenda page behind.
    await archivePage(ctx, workspaceId, input.spaceKey, page.id).catch(() => undefined);
    throw error;
  }
  // Post-commit side effects: webhook + attendee invites. Failures here must
  // never un-create the meeting, so they are logged, not thrown.
  await emitWebhookEvent(workspaceId, "meeting.created", {
    meetingId: row.id,
    projectKey: project.key,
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
      projectKey: project.key,
      meeting: { ...row, projectId: project.id },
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
  assertCanEditMeeting(ctx, workspaceId, meeting);
  assertNotArchived(meeting);
  const agendaRows = await loadAgendaRows([meeting.agendaPageId]);
  if (!agendaMissing(agendaRows.get(meeting.agendaPageId))) {
    throw new ValidationError({ key: "meetings.agendaExists" }, { agenda: "exists" });
  }
  const page = await createPage(ctx, workspaceId, input.spaceKey, { title: meeting.title, parentId: null });
  try {
    await publish(ctx, workspaceId, input.spaceKey, page.id, {
      title: meeting.title,
      contentJson: agendaSkeleton(meeting.meetingDate, locale) as never,
      message: null,
      baseVersionId: null,
      force: false,
    });
    // Relink only if the meeting still points at the agenda we saw as missing, so two
    // concurrent recreations cannot both win and fork the agenda.
    const relinked = await db
      .update(meetings)
      .set({ agendaPageId: page.id })
      .where(and(eq(meetings.id, meeting.id), eq(meetings.agendaPageId, meeting.agendaPageId)))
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
