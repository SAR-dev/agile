import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I } from "@/db/schema/issues";
import { meetingActionItems, meetingAttendees, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { memberships, statuses as ST } from "@/db/schema/workspaces";
import { countMeetingAttachments, loadMeetingAttachments } from "@/lib/attachments/list";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import * as projectService from "@/lib/projects/service";
import { type MeetingRow, meetingById } from "./access";
import type { AgendaState } from "./agenda";
import { loadAgendaRows, resolveAgendas } from "./agenda";
import type {
  MeetingAgendaView,
  MeetingAttendeeView,
  MeetingDetailView,
  MeetingKind,
  MeetingListItemView,
  MeetingListPage,
  MeetingScope,
} from "./types";

async function loadAttendees(workspaceId: string, meetingIds: readonly string[]): Promise<Map<string, MeetingAttendeeView[]>> {
  const out = new Map<string, MeetingAttendeeView[]>();
  if (meetingIds.length === 0) return out;
  // Re-validated on read: attendees who left the workspace (or were deactivated) drop out.
  const rows = await db
    .select({ meetingId: meetingAttendees.meetingId, id: U.id, name: U.name, avatarKey: U.avatarKey })
    .from(meetingAttendees)
    .innerJoin(U, and(eq(meetingAttendees.userId, U.id), isNull(U.deactivatedAt)))
    .innerJoin(meetings, eq(meetingAttendees.meetingId, meetings.id))
    .innerJoin(P, and(eq(meetings.projectId, P.id), eq(P.workspaceId, workspaceId)))
    .innerJoin(memberships, and(eq(memberships.userId, U.id), eq(memberships.workspaceId, P.workspaceId)))
    .where(inArray(meetingAttendees.meetingId, [...meetingIds]))
    .orderBy(asc(U.name));
  for (const row of rows) {
    const list = out.get(row.meetingId) ?? [];
    list.push({ id: row.id, name: row.name, avatarUrl: avatarUrlFor(row) });
    out.set(row.meetingId, list);
  }
  return out;
}

function toListItem(
  row: MeetingRow,
  agenda: MeetingAgendaView | null,
  agendaState: AgendaState,
  attendees: MeetingAttendeeView[],
  counts: { total: number; open: number },
  attachmentCount: number,
): MeetingListItemView {
  return {
    id: row.id,
    title: row.title,
    meetingDate: row.meetingDate,
    startsAt: row.startsAt?.toISOString() ?? null,
    durationMinutes: row.durationMinutes,
    location: row.location,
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

export const MEETINGS_PAGE_SIZE = 25;
const MEETINGS_MAX_PAGE_SIZE = 100;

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

function encodeCursor(cursor: MeetingCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(raw: string, scope: MeetingScope): MeetingCursor {
  try {
    const parsed = cursorSchema.parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
    if (parsed.s === scope) return parsed;
  } catch {
    // Falls through to the same error: a malformed cursor and a foreign one read alike.
  }
  throw new ValidationError({ key: "invalidCursor" }, { cursor: "invalid" });
}

/**
 * One page of a project's meetings. The upcoming/past split and the order are
 * done in the database: upcoming runs soonest first, past runs newest first,
 * ties broken by creation time then id. Paging is keyset-based on
 * `(meeting_date, created_at, id)`, so a page costs the same however many
 * meetings the project has and rows added between pages never shift it.
 */
export async function listMeetings(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  opts: { scope: MeetingScope; today: string; limit?: number; cursor?: string | null; includeArchived?: boolean },
): Promise<MeetingListPage> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "issue:view", { workspaceId, projectId: project.id });
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? MEETINGS_PAGE_SIZE), 1), MEETINGS_MAX_PAGE_SIZE);
  const upcoming = opts.scope === "upcoming";
  const after = opts.cursor ? decodeCursor(opts.cursor, opts.scope) : null;
  const today = after?.t ?? opts.today;
  const createdAtText = sql<string>`${meetings.createdAt}::text`;
  const keyset = after
    ? upcoming
      ? sql`(${meetings.meetingDate}, ${meetings.createdAt}, ${meetings.id}) > (${after.d}::date, ${after.c}::timestamptz, ${after.i}::uuid)`
      : sql`(${meetings.meetingDate}, ${meetings.createdAt}, ${meetings.id}) < (${after.d}::date, ${after.c}::timestamptz, ${after.i}::uuid)`
    : undefined;
  // F-aware split: timed meetings are upcoming until they end; all-day meetings split on the date.
  const timedEnd = sql<boolean>`(${meetings.startsAt} + (coalesce(${meetings.durationMinutes}, 60) || ' minutes')::interval) > now()`;
  const splitCondition = upcoming
    ? sql`(( ${meetings.startsAt} IS NOT NULL AND ${timedEnd}) OR (${meetings.startsAt} IS NULL AND ${meetings.meetingDate} >= ${today}::date))`
    : sql`(( ${meetings.startsAt} IS NOT NULL AND NOT ${timedEnd}) OR (${meetings.startsAt} IS NULL AND ${meetings.meetingDate} < ${today}::date))`;
  const found = await db
    .select({ row: meetings, createdAtText })
    .from(meetings)
    .where(and(eq(meetings.projectId, project.id), opts.includeArchived ? undefined : isNull(meetings.archivedAt), splitCondition, keyset))
    .orderBy(
      ...(upcoming
        ? [asc(meetings.meetingDate), asc(meetings.createdAt), asc(meetings.id)]
        : [desc(meetings.meetingDate), desc(meetings.createdAt), desc(meetings.id)]),
    )
    .limit(limit + 1);
  const hasMore = found.length > limit;
  const page = hasMore ? found.slice(0, limit) : found;
  const rows = page.map((entry) => entry.row);
  const last = page.at(-1);
  const nextCursor =
    hasMore && last ? encodeCursor({ s: opts.scope, t: today, d: last.row.meetingDate, c: last.createdAtText, i: last.row.id }) : null;

  const attendees = await loadAttendees(
    workspaceId,
    rows.map((r) => r.id),
  );
  const agendaRows = await loadAgendaRows(rows.map((r) => r.agendaPageId));
  const items = rows.length
    ? await db
        .select({ meetingId: meetingActionItems.meetingId, issueId: meetingActionItems.issueId })
        .from(meetingActionItems)
        .where(
          inArray(
            meetingActionItems.meetingId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  const counts = new Map<string, { total: number; open: number }>();
  for (const item of items) {
    const c = counts.get(item.meetingId) ?? { total: 0, open: 0 };
    c.total += 1;
    if (!item.issueId) c.open += 1;
    counts.set(item.meetingId, c);
  }
  const attachmentCounts = await countMeetingAttachments(rows.map((r) => r.id));
  const agendas = await resolveAgendas(
    ctx,
    workspaceId,
    agendaRows,
    rows.map((r) => r.agendaPageId),
    false,
  );
  return {
    items: rows.map((row) => {
      const resolved = agendas.get(row.agendaPageId) ?? { state: "missing" as const, agenda: null };
      return toListItem(
        row,
        resolved.agenda,
        resolved.state,
        attendees.get(row.id) ?? [],
        counts.get(row.id) ?? { total: 0, open: 0 },
        attachmentCounts.get(row.id) ?? 0,
      );
    }),
    nextCursor,
  };
}

/**
 * `projectKey` pins the lookup to the project in the caller's URL: a meeting
 * that belongs to another project reads as not found there, so a page can
 * never render one project's meeting under another project's breadcrumb and
 * edit permissions.
 */
export async function getMeeting(
  ctx: Ctx,
  workspaceId: string,
  meetingId: string,
  opts: { projectKey?: string } = {},
): Promise<MeetingDetailView> {
  const { meeting, projectKey } = await meetingById(ctx, workspaceId, meetingId);
  if (opts.projectKey !== undefined && opts.projectKey !== projectKey) throw new NotFoundError({ key: "meetings.notFound" });
  const [attendeesByMeeting, agendaRows] = await Promise.all([
    loadAttendees(workspaceId, [meeting.id]),
    loadAgendaRows([meeting.agendaPageId]),
  ]);
  const resolved = (await resolveAgendas(ctx, workspaceId, agendaRows, [meeting.agendaPageId], true)).get(meeting.agendaPageId) ?? {
    state: "missing" as const,
    agenda: null,
  };
  const itemRows = await db
    .select({
      id: meetingActionItems.id,
      label: meetingActionItems.label,
      assigneeId: meetingActionItems.assigneeId,
      assigneeName: U.name,
      assigneeAvatarKey: U.avatarKey,
      dueDate: meetingActionItems.dueDate,
      rank: meetingActionItems.rank,
      issueId: meetingActionItems.issueId,
      issueNumber: I.number,
      issueTitle: I.title,
      issueCategory: ST.category,
    })
    .from(meetingActionItems)
    .leftJoin(U, and(eq(meetingActionItems.assigneeId, U.id), isNull(U.deactivatedAt)))
    .leftJoin(I, and(eq(meetingActionItems.issueId, I.id), isNull(I.deletedAt)))
    .leftJoin(ST, eq(I.statusId, ST.id))
    .where(eq(meetingActionItems.meetingId, meeting.id))
    .orderBy(asc(meetingActionItems.rank), asc(meetingActionItems.createdAt), asc(meetingActionItems.id));
  const [creator] = await db.select({ id: U.id, name: U.name }).from(U).where(eq(U.id, meeting.createdBy)).limit(1);
  const attachments = (await loadMeetingAttachments([meeting.id])).get(meeting.id) ?? [];
  return {
    ...toListItem(
      meeting,
      resolved.agenda,
      resolved.state,
      attendeesByMeeting.get(meeting.id) ?? [],
      { total: itemRows.length, open: itemRows.filter((i) => !i.issueId).length },
      attachments.length,
    ),
    projectKey,
    outcomes: meeting.outcomes,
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
      issue:
        item.issueId && item.issueNumber != null
          ? {
              key: `${projectKey}-${item.issueNumber}`,
              projectKey,
              number: item.issueNumber,
              title: item.issueTitle ?? item.label,
              category: item.issueCategory ?? "todo",
            }
          : null,
    })),
    createdBy: creator ?? { id: meeting.createdBy, name: "" },
    updatedAt: meeting.updatedAt.toISOString(),
  };
}

/** Meetings whose day falls inside `[fromIso, toIso]` (calendar windows), archived excluded. */
export async function listMeetingsInRange(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  fromIso: string,
  toIso: string,
): Promise<MeetingRow[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "issue:view", { workspaceId, projectId: project.id });
  return db
    .select()
    .from(meetings)
    .where(
      and(
        eq(meetings.projectId, project.id),
        isNull(meetings.archivedAt),
        gte(meetings.meetingDate, fromIso),
        sql`${meetings.meetingDate} <= ${toIso}::date`,
      ),
    )
    .orderBy(asc(meetings.meetingDate), asc(meetings.createdAt));
}
