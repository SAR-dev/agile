import { and, asc, eq, gte, ilike, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { meetingActionItems, meetingAttendees, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { memberships, statuses as ST } from "@/db/schema/workspaces";
import { loadMeetingAttachments } from "@/lib/attachments/list";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan, effectiveProjectRole } from "@/lib/permissions/can";
import { loadPlaces } from "@/lib/places/service";
import type { MeetingPlaceView } from "@/lib/places/types";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { type MeetingProjectTag, type MeetingRow, meetingById } from "./access";
import type { AgendaState } from "./agenda";
import { loadAgendaRows, resolveAgendas } from "./agenda";
import { carriedItemIds } from "./carry-over";
import { likePattern } from "./like";
import { loadSeriesLinks } from "./series";
import { loadRecurrence } from "./series-write";
import type { MeetingAgendaView, MeetingAttendeeView, MeetingDetailView, MeetingKind, MeetingListItemView, MeetingScope } from "./types";

export async function loadAttendees(workspaceId: string, meetingIds: readonly string[]): Promise<Map<string, MeetingAttendeeView[]>> {
  const out = new Map<string, MeetingAttendeeView[]>();
  if (meetingIds.length === 0) return out;
  // Re-validated on read: attendees who left the workspace (or were deactivated) drop out.
  const rows = await db
    .select({ meetingId: meetingAttendees.meetingId, id: U.id, name: U.name, avatarKey: U.avatarKey })
    .from(meetingAttendees)
    .innerJoin(U, and(eq(meetingAttendees.userId, U.id), isNull(U.deactivatedAt)))
    .innerJoin(meetings, and(eq(meetingAttendees.meetingId, meetings.id), eq(meetings.workspaceId, workspaceId)))
    .innerJoin(memberships, and(eq(memberships.userId, U.id), eq(memberships.workspaceId, meetings.workspaceId)))
    .where(inArray(meetingAttendees.meetingId, [...meetingIds]))
    .orderBy(asc(U.name));
  for (const row of rows) {
    const list = out.get(row.meetingId) ?? [];
    list.push({ id: row.id, name: row.name, avatarUrl: avatarUrlFor(row) });
    out.set(row.meetingId, list);
  }
  return out;
}

export function toListItem(
  row: MeetingRow,
  agenda: MeetingAgendaView | null,
  agendaState: AgendaState,
  attendees: MeetingAttendeeView[],
  counts: { total: number; open: number },
  attachmentCount: number,
  project: MeetingProjectTag,
  place: MeetingPlaceView | null,
): MeetingListItemView {
  return {
    id: row.id,
    title: row.title,
    meetingDate: row.meetingDate,
    projectKey: project.projectKey,
    projectName: project.projectName,
    startsAt: row.startsAt?.toISOString() ?? null,
    durationMinutes: row.durationMinutes,
    location: row.location,
    place: place ? { id: place.id, name: place.name, archived: place.archived } : null,
    videoUrl: row.videoUrl,
    kind: (row.kind ?? "other") as MeetingKind,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    agenda,
    agendaState,
    attendees,
    actionItemCount: counts.total,
    openActionItemCount: counts.open,
    attachmentCount,
  };
}

const cursorSchema = z.object({
  /** Scope the cursor was issued for: a cursor never crosses from one list to the other. */
  s: z.enum(["upcoming", "past"]),
  /** The "today" the series started with, so the split cannot shift between pages (midnight). */
  t: z.iso.date(),
  d: z.iso.date(),
  /** `created_at` as Postgres printed it (microseconds): a JS Date would truncate and skip or repeat rows. */
  c: z.string().min(1).max(64),
  i: z.uuid(),
});
type MeetingCursor = z.infer<typeof cursorSchema>;

export function encodeCursor(cursor: MeetingCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeCursor(raw: string, scope: MeetingScope): MeetingCursor {
  try {
    const parsed = cursorSchema.parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
    if (parsed.s === scope) return parsed;
  } catch {
    // Falls through to the same error: a malformed cursor and a foreign one read alike.
  }
  throw new ValidationError({ key: "invalidCursor" }, { cursor: "invalid" });
}

/**
 * One meeting of the workspace. `projectKey` pins the lookup to a project tag: a
 * meeting with another tag (or none) reads as not found, for callers that must not
 * render a meeting under another project's context.
 */
export async function getMeeting(
  ctx: Ctx,
  workspaceId: string,
  meetingId: string,
  opts: { projectKey?: string } = {},
): Promise<MeetingDetailView> {
  const { meeting, projectKey, projectName } = await meetingById(ctx, workspaceId, meetingId);
  if (opts.projectKey !== undefined && opts.projectKey !== projectKey) throw new NotFoundError({ key: "meetings.notFound" });
  const [attendeesByMeeting, agendaRows] = await Promise.all([
    loadAttendees(workspaceId, [meeting.id]),
    loadAgendaRows([meeting.agendaPageId]),
  ]);
  const resolved = (await resolveAgendas(ctx, workspaceId, agendaRows, [meeting.agendaPageId], true)).get(meeting.agendaPageId) ?? {
    state: "missing" as const,
    agenda: null,
  };
  // The ticket's own project, which differs from the meeting's tag when an untagged meeting converts into a chosen project.
  const IP = alias(P, "ticket_project");
  const itemRows = await db
    .select({
      id: meetingActionItems.id,
      label: meetingActionItems.label,
      assigneeId: meetingActionItems.assigneeId,
      assigneeName: U.name,
      assigneeAvatarKey: U.avatarKey,
      dueDate: meetingActionItems.dueDate,
      rank: meetingActionItems.rank,
      ticketId: meetingActionItems.ticketId,
      ticketNumber: I.number,
      ticketProjectKey: IP.key,
      ticketTitle: I.title,
      ticketProjectId: I.projectId,
      ticketCategory: ST.category,
      completedAt: meetingActionItems.completedAt,
    })
    .from(meetingActionItems)
    .leftJoin(U, eq(meetingActionItems.assigneeId, U.id))
    .leftJoin(I, and(eq(meetingActionItems.ticketId, I.id), isNull(I.deletedAt)))
    .leftJoin(IP, eq(I.projectId, IP.id))
    .leftJoin(ST, eq(I.statusId, ST.id))
    .where(eq(meetingActionItems.meetingId, meeting.id))
    .orderBy(asc(meetingActionItems.rank), asc(meetingActionItems.createdAt), asc(meetingActionItems.id));
  // Meetings are workspace-wide, their tickets are not: a ticket of a restricted
  // project the viewer is not on reads only as "created", with no key or title.
  const isHidden = (projectId: string | null) => projectId !== null && effectiveProjectRole(ctx, { workspaceId, projectId }) === null;
  const [creator] = await db.select({ id: U.id, name: U.name }).from(U).where(eq(U.id, meeting.createdBy)).limit(1);
  const attachments = (await loadMeetingAttachments([meeting.id])).get(meeting.id) ?? [];
  const carried = await carriedItemIds(itemRows.map((item) => item.id));
  const counted = itemRows.filter((item) => !carried.has(item.id));
  return {
    ...toListItem(
      meeting,
      resolved.agenda,
      resolved.state,
      attendeesByMeeting.get(meeting.id) ?? [],
      { total: counted.length, open: counted.filter((i) => !i.ticketId && !i.completedAt).length },
      attachments.length,
      { projectKey, projectName },
      (await loadPlaces(workspaceId, [meeting.placeId])).get(meeting.placeId ?? "") ?? null,
    ),
    outcomes: meeting.outcomes,
    recurrence: meeting.recurrenceId ? await loadRecurrence(meeting.recurrenceId) : null,
    series: await loadSeriesLinks(workspaceId, meeting),
    attachments,
    actionItems: itemRows.map((item) => ({
      id: item.id,
      label: item.label,
      assignee:
        item.assigneeId && item.assigneeName
          ? {
              id: item.assigneeId,
              name: item.assigneeName,
              avatarUrl: avatarUrlFor({ id: item.assigneeId, avatarKey: item.assigneeAvatarKey }),
            }
          : null,
      dueDate: item.dueDate,
      rank: item.rank,
      ticketHidden: isHidden(item.ticketProjectId),
      completed: item.completedAt !== null,
      carriedOver: carried.has(item.id),
      ticket:
        !isHidden(item.ticketProjectId) && item.ticketId && item.ticketNumber != null && item.ticketProjectKey
          ? {
              key: `${item.ticketProjectKey}-${item.ticketNumber}`,
              projectKey: item.ticketProjectKey,
              number: item.ticketNumber,
              title: item.ticketTitle ?? item.label,
              category: item.ticketCategory ?? "todo",
            }
          : null,
    })),
    createdBy: creator ?? { id: meeting.createdBy, name: "" },
    updatedAt: meeting.updatedAt.toISOString(),
  };
}

/**
 * Meetings of the workspace whose day falls inside `[fromIso, toIso]` (calendar windows). Archived meetings are left
 * out unless `includeArchived`. Ordered by day, all-day meetings first, then start time, then title.
 */
export async function listMeetingsInRange(
  ctx: Ctx,
  workspaceId: string,
  fromIso: string,
  toIso: string,
  opts: {
    /** Project tag filter; an unknown key matches nothing. */
    projectKey?: string;
    /** Title search (case-insensitive substring). */
    query?: string;
    kind?: MeetingKind;
    includeArchived?: boolean;
    /** Only meetings in this place. */
    placeId?: string;
    /** Only meetings this member attends. */
    memberId?: string;
  } = {},
): Promise<MeetingRow[]> {
  assertCan(ctx, "meeting:view", { workspaceId });
  const projectId = opts.projectKey ? await projectIdByKey(workspaceId, opts.projectKey) : undefined;
  // A tag filter for a project that does not exist matches nothing.
  if (opts.projectKey && !projectId) return [];
  return db
    .select()
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        projectId ? eq(meetings.projectId, projectId) : undefined,
        opts.includeArchived ? undefined : isNull(meetings.archivedAt),
        gte(meetings.meetingDate, fromIso),
        sql`${meetings.meetingDate} <= ${toIso}::date`,
        opts.query ? ilike(meetings.title, likePattern(opts.query)) : undefined,
        opts.kind ? eq(meetings.kind, opts.kind) : undefined,
        opts.placeId ? eq(meetings.placeId, opts.placeId) : undefined,
        opts.memberId
          ? inArray(
              meetings.id,
              db.select({ id: meetingAttendees.meetingId }).from(meetingAttendees).where(eq(meetingAttendees.userId, opts.memberId)),
            )
          : undefined,
      ),
    )
    .orderBy(
      asc(meetings.meetingDate),
      // All-day meetings (no start time) lead the day, then timed ones by start.
      asc(sql`(${meetings.startsAt} IS NOT NULL)`),
      asc(meetings.startsAt),
      asc(meetings.title),
      asc(meetings.id),
    );
}

/** The id of a workspace's project by key, for the tag filter; null when there is none. No view check: the tag is a filter, not a boundary. */
export async function projectIdByKey(workspaceId: string, key: string): Promise<string | null> {
  const [row] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, key)))
    .limit(1);
  return row?.id ?? null;
}
