import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I } from "@/db/schema/issues";
import { meetingActionItems, meetingAttendees, meetingReminders, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { pages, pageVersions, spaces } from "@/db/schema/wiki";
import { memberships, statuses as ST } from "@/db/schema/workspaces";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { createWithin, finishCreate, type StagedIssue } from "@/lib/issues/create";
import { validateRefs } from "@/lib/issues/validate";
import { logger } from "@/lib/logger";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan, can, isProjectLead } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import * as projectService from "@/lib/projects/service";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { emitWebhookEvent } from "@/lib/webhooks/emit";
import { publish } from "@/lib/wiki/drafts";
import { archivePage, createPage, renamePage } from "@/lib/wiki/pages";
import { loadSpace, resolvePageAccess, spaceResource } from "@/lib/wiki/shared";
import { notifyMeetingUsers } from "./notify";
import type { CreateMeetingInput, UpdateActionItemInput, UpdateMeetingInput } from "./schemas";
import type {
  MeetingAgendaView,
  MeetingAttendeeView,
  MeetingConversionResult,
  MeetingDetailView,
  MeetingKind,
  MeetingListItemView,
  MeetingListPage,
  MeetingScope,
  MeetingUpdateResult,
} from "./types";

type MeetingRow = typeof meetings.$inferSelect;

async function meetingById(ctx: Ctx, workspaceId: string, meetingId: string) {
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
function assertCanEditMeeting(ctx: Ctx, workspaceId: string, meeting: Pick<MeetingRow, "projectId">): void {
  assertCan(ctx, "issue:edit", { workspaceId, projectId: meeting.projectId });
}

/** Archived meetings are read-only history: writes are refused until restored (idea I). */
function assertNotArchived(meeting: Pick<MeetingRow, "archivedAt">): void {
  if (meeting.archivedAt) throw new ValidationError({ key: "meetings.archived" }, { meeting: "archived" });
}

/** Archive/restore: only the creator, a project lead, or a workspace owner (implicit lead). */
function assertCanArchiveMeeting(ctx: Ctx, workspaceId: string, meeting: MeetingRow): void {
  if (meeting.createdBy === ctx.userId || isProjectLead(ctx, workspaceId, meeting.projectId)) return;
  // Same not-found/forbidden split as assertCan for non-members.
  assertCan(ctx, "issue:view", { workspaceId, projectId: meeting.projectId });
  throw new ForbiddenError("Forbidden");
}

/** Derive the stored meeting day from a timed start in the creator's timezone (idea F, option 1). */
function dateInTimeZone(instantIso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instantIso));
}

/**
 * The stored meeting day. A timed start always wins: `meeting_date` is derived
 * from it in the caller's zone, so the day and the instant can never disagree
 * (the edit form sends the old date next to a changed start time). An all-day
 * meeting needs an explicit date.
 */
function resolveMeetingDate(input: { meetingDate?: string; startsAt?: string | null }, timeZone: string): string | undefined {
  if (input.startsAt) return dateInTimeZone(input.startsAt, timeZone);
  return input.meetingDate;
}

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

type AgendaRow = {
  pageId: string;
  spaceKey: string;
  title: string;
  inheritSpaceAccess: boolean;
  archivedAt: Date | null;
  deletedAt: Date | null;
};
export type AgendaState = "ok" | "restricted" | "missing";

async function loadAgendaRows(pageIds: readonly string[]): Promise<Map<string, AgendaRow>> {
  const out = new Map<string, AgendaRow>();
  if (pageIds.length === 0) return out;
  const rows = await db
    .select({
      pageId: pages.id,
      spaceKey: spaces.key,
      title: pages.title,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      archivedAt: pages.archivedAt,
      deletedAt: pages.deletedAt,
    })
    .from(pages)
    .innerJoin(spaces, eq(pages.spaceId, spaces.id))
    .where(inArray(pages.id, [...pageIds]));
  for (const row of rows) out.set(row.pageId, row);
  return out;
}

/** Missing/deleted/archived agenda ≠ restricted agenda: the UI words them differently and only missing can be recreated. */
function agendaMissing(row: AgendaRow | undefined): boolean {
  return !row || row.deletedAt !== null || row.archivedAt !== null;
}

type ResolvedAgenda = { state: AgendaState; agenda: MeetingAgendaView | null };

/**
 * Agenda links only when the caller can actually view the page; the title never
 * leaks through a restricted space. Missing/archived/deleted agendas report
 * "missing" (recreatable); inaccessible ones report "restricted".
 *
 * Resolved in one batch: each distinct space is loaded once (not once per
 * meeting) and the per-page checks run in parallel, so a long meeting list does
 * not pay two sequential round trips per row.
 */
async function resolveAgendas(
  ctx: Ctx,
  workspaceId: string,
  agendaRows: ReadonlyMap<string, AgendaRow>,
  pageIds: readonly string[],
  withEdit: boolean,
): Promise<Map<string, ResolvedAgenda>> {
  const out = new Map<string, ResolvedAgenda>();
  const live: AgendaRow[] = [];
  for (const pageId of new Set(pageIds)) {
    const row = agendaRows.get(pageId);
    if (row && !agendaMissing(row)) live.push(row);
    else out.set(pageId, { state: "missing", agenda: null });
  }
  const spacesByKey = new Map<string, Awaited<ReturnType<typeof loadSpace>> | null>();
  await Promise.all(
    [...new Set(live.map((row) => row.spaceKey))].map(async (key) => {
      try {
        spacesByKey.set(key, await loadSpace(ctx, workspaceId, key));
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        spacesByKey.set(key, null);
      }
    }),
  );
  await Promise.all(
    live.map(async (row) => {
      const space = spacesByKey.get(row.spaceKey);
      if (!space) {
        out.set(row.pageId, { state: "restricted", agenda: null });
        return;
      }
      const pageAccess = await resolvePageAccess(ctx, workspaceId, space.s, space.memberAccess, {
        id: row.pageId,
        inheritSpaceAccess: row.inheritSpaceAccess,
      });
      const resource = { workspaceId, space: spaceResource(space.s, space.memberAccess), pageAccess };
      if (!can(ctx, "page:view", resource)) {
        out.set(row.pageId, { state: "restricted", agenda: null });
        return;
      }
      out.set(row.pageId, {
        state: "ok",
        agenda: { pageId: row.pageId, spaceKey: row.spaceKey, title: row.title, canEdit: withEdit && can(ctx, "page:edit", resource) },
      });
    }),
  );
  return out;
}

async function validateAttendees(workspaceId: string, attendeeIds: readonly string[]): Promise<string[]> {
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

/**
 * The agenda page holds the agenda and the running notes. Outcomes are NOT a
 * heading here: the meeting's own `outcomes` field is the single place they
 * are recorded, so there is never a second, diverging copy in the page.
 */
const SKELETON_HEADINGS: Record<string, [string, string]> = {
  ja: ["議題", "メモ"],
};

function agendaSkeleton(meetingDate: string, locale: string) {
  const [agenda, notes] = SKELETON_HEADINGS[locale] ?? ["Agenda", "Notes"];
  const heading = (text: string) => ({
    type: "heading",
    attrs: { level: 2 },
    content: [{ type: "text", text }],
  });
  const paragraph = { type: "paragraph" };
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: meetingDate }] }, heading(agenda), paragraph, heading(notes), paragraph],
  } as { type: string; content: Record<string, unknown>[] } & Record<string, unknown>;
}

function toListItem(
  row: MeetingRow,
  agenda: MeetingAgendaView | null,
  agendaState: AgendaState,
  attendees: MeetingAttendeeView[],
  counts: { total: number; open: number },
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
      return toListItem(row, resolved.agenda, resolved.state, attendees.get(row.id) ?? [], counts.get(row.id) ?? { total: 0, open: 0 });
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
  return {
    ...toListItem(meeting, resolved.agenda, resolved.state, attendeesByMeeting.get(meeting.id) ?? [], {
      total: itemRows.length,
      open: itemRows.filter((i) => !i.issueId).length,
    }),
    projectKey,
    outcomes: meeting.outcomes,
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
async function syncAgendaPage(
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

export async function updateMeeting(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<UpdateMeetingInput, "workspaceId">,
  opts: { timeZone?: string } = {},
): Promise<MeetingUpdateResult> {
  const { meeting, projectKey } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId, meeting);
  assertNotArchived(meeting);
  const attendeeIds = input.attendeeIds !== undefined ? await validateAttendees(workspaceId, input.attendeeIds) : null;
  const expected = input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : null;
  // A day-only change on a timed meeting would leave the instant on the old day. Callers must send the new
  // start too (or `startsAt: null` to make it all-day); the UI always does, so this guards direct API use.
  if (input.startsAt === undefined && input.meetingDate !== undefined && meeting.startsAt && input.meetingDate !== meeting.meetingDate) {
    throw new ValidationError({ key: "meetings.dateNeedsStart" }, { startsAt: "required" });
  }
  const nextDate = resolveMeetingDate(input, opts.timeZone ?? "UTC");
  const rescheduled =
    (nextDate !== undefined && nextDate !== meeting.meetingDate) ||
    (input.startsAt !== undefined &&
      (input.startsAt ? new Date(input.startsAt).getTime() : null) !== (meeting.startsAt?.getTime() ?? null));
  let addedAttendees: string[] = [];
  await db.transaction(async (tx) => {
    // Lock the row so the marker check and the write are one step: two editors cannot both pass it.
    const [locked] = await tx
      .select({ updatedAt: meetings.updatedAt })
      .from(meetings)
      .where(eq(meetings.id, meeting.id))
      .limit(1)
      .for("update");
    if (!locked) throw new NotFoundError({ key: "meetings.notFound" });
    // Millisecond precision: the marker round-trips through a JS Date.
    if (expected && locked.updatedAt.getTime() !== expected.getTime()) {
      throw new ConflictError({ key: "meetings.conflict" });
    }
    const patch: Partial<MeetingRow> = {};
    if (input.title !== undefined) patch.title = input.title.trim();
    if (input.startsAt !== undefined) patch.startsAt = input.startsAt ? new Date(input.startsAt) : null;
    if (input.durationMinutes !== undefined) patch.durationMinutes = input.durationMinutes;
    if (input.location !== undefined) patch.location = input.location?.trim() ? input.location.trim() : null;
    if (input.videoUrl !== undefined) patch.videoUrl = input.videoUrl;
    if (input.kind !== undefined) patch.kind = input.kind;
    if (nextDate !== undefined) patch.meetingDate = nextDate;
    if (input.outcomes !== undefined) patch.outcomes = input.outcomes?.trim() ? input.outcomes : null;
    let attendeesChanged = false;
    if (attendeeIds !== null) {
      // Apply the difference rather than delete-and-reinsert everyone.
      const current = (
        await tx.select({ userId: meetingAttendees.userId }).from(meetingAttendees).where(eq(meetingAttendees.meetingId, meeting.id))
      ).map((r) => r.userId);
      const added = attendeeIds.filter((id) => !current.includes(id));
      const removed = current.filter((id) => !attendeeIds.includes(id));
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
    // An attendee-only change never touches the meetings row, so bump the marker explicitly.
    if (Object.keys(patch).length > 0 || attendeesChanged) {
      await tx
        .update(meetings)
        .set({ ...patch, updatedAt: sql`now()` })
        .where(eq(meetings.id, meeting.id));
    }
    // A new time deserves a new day-of reminder: forget the ones already sent for the old slot.
    if (rescheduled) await tx.delete(meetingReminders).where(eq(meetingReminders.meetingId, meeting.id));
  });
  const agendaSynced =
    input.title !== undefined || nextDate !== undefined
      ? await syncAgendaPage(ctx, workspaceId, meeting, { title: input.title?.trim(), meetingDate: nextDate })
      : true;
  const fresh = await getMeeting(ctx, workspaceId, meeting.id);
  if (addedAttendees.length > 0) {
    await notifyMeetingUsers({
      workspaceId,
      actorId: ctx.userId,
      projectKey,
      meeting: {
        id: fresh.id,
        projectId: meeting.projectId,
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
        projectId: meeting.projectId,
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

export async function addActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; label: string; assigneeId?: string | null; dueDate?: string | null },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId, meeting);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    if (input.assigneeId) {
      await validateRefs(tx, { assigneeId: input.assigneeId }, meeting.projectId, workspaceId);
    }
    const [last] = await tx
      .select({ rank: meetingActionItems.rank })
      .from(meetingActionItems)
      .where(eq(meetingActionItems.meetingId, meeting.id))
      .orderBy(desc(meetingActionItems.rank))
      .limit(1);
    await tx.insert(meetingActionItems).values({
      meetingId: meeting.id,
      label: input.label.trim(),
      assigneeId: input.assigneeId ?? null,
      dueDate: input.dueDate ?? null,
      rank: rankBetween(last?.rank ?? null, null),
    });
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/**
 * Edit an action item's label. Only items that are still open can change: once
 * converted, the label is the issue's title at the time and the issue is the
 * record, so editing the item would silently diverge from it. The row is locked
 * so an edit cannot race a conversion.
 */
export async function updateActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<UpdateActionItemInput, "workspaceId">,
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId, meeting);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    if (input.assigneeId) {
      await validateRefs(tx, { assigneeId: input.assigneeId }, meeting.projectId, workspaceId);
    }
    const patch: Partial<typeof meetingActionItems.$inferInsert> = {};
    if (input.label !== undefined) patch.label = input.label.trim();
    if (input.assigneeId !== undefined) patch.assigneeId = input.assigneeId;
    if (input.dueDate !== undefined) patch.dueDate = input.dueDate;
    if (Object.keys(patch).length > 0) {
      await tx.update(meetingActionItems).set(patch).where(eq(meetingActionItems.id, item.id));
    }
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/** Remove an open action item (converted items are kept: they are the link to their issue). */
export async function deleteActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId, meeting);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    await tx.delete(meetingActionItems).where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockOpenActionItem(tx: Tx, meetingId: string, actionItemId: string) {
  const [item] = await tx
    .select()
    .from(meetingActionItems)
    .where(and(eq(meetingActionItems.id, actionItemId), eq(meetingActionItems.meetingId, meetingId)))
    .limit(1)
    .for("update");
  if (!item) throw new NotFoundError({ key: "meetings.actionItemNotFound" });
  if (item.issueId) {
    throw new ValidationError({ key: "meetings.actionItemConverted" }, { actionItem: "converted" });
  }
  return item;
}

/** Reorder an open action item one step (idea E). Converted items keep their place. */
export async function moveActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string; direction: "up" | "down" },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId, meeting);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    const rows = await tx
      .select({ id: meetingActionItems.id, rank: meetingActionItems.rank })
      .from(meetingActionItems)
      .where(eq(meetingActionItems.meetingId, meeting.id))
      .orderBy(asc(meetingActionItems.rank), asc(meetingActionItems.createdAt), asc(meetingActionItems.id));
    const index = rows.findIndex((r) => r.id === item.id);
    const target = input.direction === "up" ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= rows.length) return;
    const rest = rows.filter((r) => r.id !== item.id);
    const prev = rest[target - 1]?.rank ?? null;
    const next = rest[target]?.rank ?? null;
    await tx
      .update(meetingActionItems)
      .set({ rank: rankBetween(prev, next) })
      .where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/**
 * Drop an open action item next to another one (idea E, drag-and-drop).
 *
 * Exactly one neighbour is named: `beforeId` puts the item immediately above
 * that row, `afterId` immediately below it (use `afterId` of the last row to
 * move to the end). Converted items may be a neighbour but never the dragged
 * item, so they keep their place like in `moveActionItem`. Only the dragged
 * row's rank is rewritten.
 */
export async function reorderActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string; beforeId?: string; afterId?: string },
): Promise<MeetingDetailView> {
  if (Boolean(input.beforeId) === Boolean(input.afterId)) {
    throw new ValidationError({ key: "meetings.reorderTarget" }, { target: "exactlyOne" });
  }
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId, meeting);
  assertNotArchived(meeting);
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    const rest = (
      await tx
        .select({ id: meetingActionItems.id, rank: meetingActionItems.rank })
        .from(meetingActionItems)
        .where(eq(meetingActionItems.meetingId, meeting.id))
        .orderBy(asc(meetingActionItems.rank), asc(meetingActionItems.createdAt), asc(meetingActionItems.id))
    ).filter((r) => r.id !== item.id);
    const neighbourId = input.beforeId ?? input.afterId;
    const at = rest.findIndex((r) => r.id === neighbourId);
    // Unknown, foreign-meeting and self targets all land here.
    if (at === -1) throw new NotFoundError({ key: "meetings.actionItemNotFound" });
    const insertAt = input.beforeId ? at : at + 1;
    const prev = rest[insertAt - 1]?.rank ?? null;
    const next = rest[insertAt]?.rank ?? null;
    await tx
      .update(meetingActionItems)
      .set({ rank: rankBetween(prev, next) })
      .where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}

/** Soft-archive a meeting (idea I): hidden from list/calendar/search/feed until restored. Creator or project lead only. */
export async function archiveMeeting(ctx: Ctx, workspaceId: string, input: { meetingId: string }): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanArchiveMeeting(ctx, workspaceId, meeting);
  if (!meeting.archivedAt) {
    await db.update(meetings).set({ archivedAt: now(), archivedBy: ctx.userId }).where(eq(meetings.id, meeting.id));
  }
  return getMeeting(ctx, workspaceId, meeting.id);
}

/** Restore an archived meeting (idea I). Same gate as archive. */
export async function restoreMeeting(ctx: Ctx, workspaceId: string, input: { meetingId: string }): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanArchiveMeeting(ctx, workspaceId, meeting);
  if (meeting.archivedAt) {
    await db.update(meetings).set({ archivedAt: null, archivedBy: null }).where(eq(meetings.id, meeting.id));
  }
  return getMeeting(ctx, workspaceId, meeting.id);
}

/**
 * One-click conversion: create the issue in the meeting's project and stamp
 * the item. The item row is locked (SELECT ... FOR UPDATE) and the issue is
 * inserted inside that same transaction, so the issue and the stamp commit
 * together or not at all: a crash or a failed stamp can no longer leave an
 * unlinked issue behind (and a retry can no longer create a second one).
 * Concurrent double-submits serialize on the row lock: the second caller
 * unblocks only after the first stamps issueId and returns the same issue.
 * Template subtasks, the read-back and automations need the committed row, so
 * they run after the commit; their failure never un-does the conversion.
 * The item's assignee/due date carry onto the issue (idea E); an assignee who
 * is no longer eligible converts unassigned and is reported via `assigneeDropped`.
 */
export async function createIssueFromActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string },
): Promise<MeetingConversionResult> {
  const { meeting, projectKey } = await meetingById(ctx, workspaceId, input.meetingId);
  assertNotArchived(meeting);
  const staged: { issue?: StagedIssue; assigneeDropped?: boolean } = {};
  await db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(meetingActionItems)
      .where(and(eq(meetingActionItems.id, input.actionItemId), eq(meetingActionItems.meetingId, meeting.id)))
      .limit(1)
      .for("update");
    if (!item) throw new NotFoundError({ key: "meetings.actionItemNotFound" });
    if (item.issueId) return;
    let assigneeId = item.assigneeId;
    if (assigneeId) {
      try {
        await validateRefs(tx, { assigneeId }, meeting.projectId, workspaceId);
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        assigneeId = null;
        staged.assigneeDropped = true;
      }
    }
    staged.issue = await createWithin(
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
    await tx.update(meetingActionItems).set({ issueId: staged.issue.id }).where(eq(meetingActionItems.id, item.id));
  });
  if (staged.issue) {
    try {
      await finishCreate(ctx, workspaceId, staged.issue);
    } catch (error) {
      // The issue exists and is linked; a failing automation must not make the conversion look failed.
      logger.warn({ err: error, meetingId: meeting.id }, "meetings: post-create steps failed after conversion");
    }
  }
  const detail = await getMeeting(ctx, workspaceId, meeting.id);
  return staged.assigneeDropped ? { ...detail, assigneeDropped: true } : detail;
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
