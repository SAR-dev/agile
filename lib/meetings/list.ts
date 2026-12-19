import { and, asc, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingActionItems, meetings } from "@/db/schema/meetings";
import { countMeetingAttachments } from "@/lib/attachments/list";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { loadAgendaRows, resolveAgendas } from "./agenda";
import { decodeCursor, encodeCursor, loadAttendees, toListItem } from "./read";
import type { MeetingKind, MeetingListPage, MeetingScope } from "./types";

export const MEETINGS_PAGE_SIZE = 25;
export const MEETINGS_MAX_PAGE_SIZE = 100;

/** Escapes `%`, `_` and `\\` so a search for "100%" matches the text, not everything. */
const likePattern = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;

/**
 * One page of a project's meetings. The upcoming/past split and the order are
 * done in the database: upcoming runs soonest first, past runs newest first,
 * ties broken by creation time then id. Paging is keyset-based on
 * `(meeting_date, created_at, id)`, so a page costs the same however many
 * meetings the project has and rows added between pages never shift it. The
 * title search and kind filter are part of the same query, so they never
 * change how paging behaves.
 */
export async function listMeetings(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  opts: {
    scope: MeetingScope;
    today: string;
    limit?: number;
    cursor?: string | null;
    includeArchived?: boolean;
    /** Title search (case-insensitive substring). */
    query?: string;
    kind?: MeetingKind;
  },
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
    .where(
      and(
        eq(meetings.projectId, project.id),
        opts.includeArchived ? undefined : isNull(meetings.archivedAt),
        splitCondition,
        keyset,
        opts.query ? ilike(meetings.title, likePattern(opts.query)) : undefined,
        opts.kind ? eq(meetings.kind, opts.kind) : undefined,
      ),
    )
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
