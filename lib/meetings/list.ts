import { and, asc, desc, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingActionItems, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { countMeetingAttachments } from "@/lib/attachments/list";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import { loadPlaces } from "@/lib/places/service";
import { loadAgendaRows, resolveAgendas } from "./agenda";
import { carriedItemIds } from "./carry-over";
import { likePattern } from "./like";
import { decodeCursor, encodeCursor, loadAttendees, projectIdByKey, toListItem } from "./read";
import type { MeetingKind, MeetingListPage, MeetingScope } from "./types";

export const MEETINGS_PAGE_SIZE = 25;
export const MEETINGS_MAX_PAGE_SIZE = 100;

/**
 * One page of a workspace's meetings, optionally narrowed to one project tag. The upcoming/past split and the order are
 * done in the database: upcoming runs soonest first, past runs newest first,
 * ties broken by creation time then id. Paging is keyset-based on
 * `(meeting_date, created_at, id)`, so a page costs the same however many
 * meetings the workspace has and rows added between pages never shift it. The
 * title search and kind filter are part of the same query, so they never
 * change how paging behaves.
 */
export async function listMeetings(
  ctx: Ctx,
  workspaceId: string,
  opts: {
    scope: MeetingScope;
    /** Project tag filter. The tag is a filter, never an access boundary; an unknown key matches nothing. */
    projectKey?: string;
    today: string;
    limit?: number;
    cursor?: string | null;
    includeArchived?: boolean;
    /** Title search (case-insensitive substring). */
    query?: string;
    kind?: MeetingKind;
    /** Only meetings in this place. */
    placeId?: string;
  },
): Promise<MeetingListPage> {
  assertCan(ctx, "meeting:view", { workspaceId });
  const projectId = opts.projectKey ? await projectIdByKey(workspaceId, opts.projectKey) : undefined;
  if (opts.projectKey && !projectId) return { items: [], nextCursor: null };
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
    .select({ row: meetings, createdAtText, projectKey: P.key, projectName: P.name })
    .from(meetings)
    .leftJoin(P, eq(meetings.projectId, P.id))
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        projectId ? eq(meetings.projectId, projectId) : undefined,
        opts.includeArchived ? undefined : isNull(meetings.archivedAt),
        splitCondition,
        keyset,
        opts.query ? ilike(meetings.title, likePattern(opts.query)) : undefined,
        opts.kind ? eq(meetings.kind, opts.kind) : undefined,
        opts.placeId ? eq(meetings.placeId, opts.placeId) : undefined,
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
  const tags = new Map(page.map((entry) => [entry.row.id, { projectKey: entry.projectKey, projectName: entry.projectName }]));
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
        .select({
          id: meetingActionItems.id,
          meetingId: meetingActionItems.meetingId,
          ticketId: meetingActionItems.ticketId,
          completedAt: meetingActionItems.completedAt,
        })
        .from(meetingActionItems)
        .where(
          inArray(
            meetingActionItems.meetingId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  const counts = new Map<string, { total: number; open: number }>();
  const carried = await carriedItemIds(items.map((item) => item.id));
  for (const item of items) {
    if (carried.has(item.id)) continue;
    const c = counts.get(item.meetingId) ?? { total: 0, open: 0 };
    c.total += 1;
    if (!item.ticketId && !item.completedAt) c.open += 1;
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
  const placeMap = await loadPlaces(
    workspaceId,
    rows.map((r) => r.placeId),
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
        tags.get(row.id) ?? { projectKey: null, projectName: null },
        placeMap.get(row.placeId ?? "") ?? null,
      );
    }),
    nextCursor,
  };
}
