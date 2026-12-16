import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I } from "@/db/schema/issues";
import { meetingActionItems, meetingAttendees, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { pages, pageVersions, spaces } from "@/db/schema/wiki";
import { memberships, statuses as ST } from "@/db/schema/workspaces";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { create } from "@/lib/issues/create";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan, can } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { publish } from "@/lib/wiki/drafts";
import { archivePage, createPage, renamePage } from "@/lib/wiki/pages";
import { loadSpace, resolvePageAccess, spaceResource } from "@/lib/wiki/shared";
import type { CreateMeetingInput, UpdateActionItemInput, UpdateMeetingInput } from "./schemas";
import type { MeetingAgendaView, MeetingAttendeeView, MeetingDetailView, MeetingListItemView } from "./types";

type MeetingRow = typeof meetings.$inferSelect;

async function meetingById(ctx: Ctx, workspaceId: string, meetingId: string) {
  const [row] = await db
    .select({ meeting: meetings, projectKey: P.key })
    .from(meetings)
    .innerJoin(P, eq(meetings.projectId, P.id))
    .where(and(eq(meetings.id, meetingId), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Meeting not found");
  assertCan(ctx, "issue:view", { workspaceId, projectId: row.meeting.projectId });
  return row;
}

async function loadAttendees(workspaceId: string, meetingIds: readonly string[]): Promise<Map<string, MeetingAttendeeView[]>> {
  const out = new Map<string, MeetingAttendeeView[]>();
  if (meetingIds.length === 0) return out;
  // Re-validated on read: attendees who left the workspace (or were deactivated) drop out.
  const rows = await db
    .select({ meetingId: meetingAttendees.meetingId, id: U.id, name: U.name })
    .from(meetingAttendees)
    .innerJoin(U, and(eq(meetingAttendees.userId, U.id), isNull(U.deactivatedAt)))
    .innerJoin(meetings, eq(meetingAttendees.meetingId, meetings.id))
    .innerJoin(P, and(eq(meetings.projectId, P.id), eq(P.workspaceId, workspaceId)))
    .innerJoin(memberships, and(eq(memberships.userId, U.id), eq(memberships.workspaceId, P.workspaceId)))
    .where(inArray(meetingAttendees.meetingId, [...meetingIds]))
    .orderBy(asc(U.name));
  for (const row of rows) {
    const list = out.get(row.meetingId) ?? [];
    list.push({ id: row.id, name: row.name });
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
    throw new ValidationError("Attendees must be members of this workspace", { attendeeIds: "invalid" });
  }
  return unique;
}

const SKELETON_HEADINGS: Record<string, [string, string, string]> = {
  ja: ["議題", "メモ", "決定事項"],
};

function agendaSkeleton(meetingDate: string, locale: string) {
  const [agenda, notes, outcomes] = SKELETON_HEADINGS[locale] ?? ["Agenda", "Notes", "Outcomes"];
  const heading = (text: string) => ({
    type: "heading",
    attrs: { level: 2 },
    content: [{ type: "text", text }],
  });
  const paragraph = { type: "paragraph" };
  return {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: meetingDate }] },
      heading(agenda),
      paragraph,
      heading(notes),
      paragraph,
      heading(outcomes),
      paragraph,
    ],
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
    agenda,
    agendaState,
    attendees,
    actionItemCount: counts.total,
    openActionItemCount: counts.open,
  };
}

export async function listMeetings(ctx: Ctx, workspaceId: string, projectKey: string): Promise<MeetingListItemView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "issue:view", { workspaceId, projectId: project.id });
  const rows = await db
    .select()
    .from(meetings)
    .where(eq(meetings.projectId, project.id))
    .orderBy(desc(meetings.meetingDate), desc(meetings.createdAt));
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
  return rows.map((row) => {
    const resolved = agendas.get(row.agendaPageId) ?? { state: "missing" as const, agenda: null };
    return toListItem(row, resolved.agenda, resolved.state, attendees.get(row.id) ?? [], counts.get(row.id) ?? { total: 0, open: 0 });
  });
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
  if (opts.projectKey !== undefined && opts.projectKey !== projectKey) throw new NotFoundError("Meeting not found");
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
      issueId: meetingActionItems.issueId,
      issueNumber: I.number,
      issueTitle: I.title,
      issueCategory: ST.category,
    })
    .from(meetingActionItems)
    .leftJoin(I, and(eq(meetingActionItems.issueId, I.id), isNull(I.deletedAt)))
    .leftJoin(ST, eq(I.statusId, ST.id))
    .where(eq(meetingActionItems.meetingId, meeting.id))
    .orderBy(asc(meetingActionItems.createdAt), asc(meetingActionItems.id));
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
): Promise<MeetingDetailView> {
  const project = await projectService.getScoped(ctx, workspaceId, input.projectKey);
  assertCan(ctx, "issue:create", { workspaceId, projectId: project.id });
  const title = input.title.trim();
  const attendeeIds = await validateAttendees(workspaceId, input.attendeeIds);
  const page = await createPage(ctx, workspaceId, input.spaceKey, { title, parentId: null });
  let row: MeetingRow;
  try {
    await publish(ctx, workspaceId, input.spaceKey, page.id, {
      title,
      contentJson: agendaSkeleton(input.meetingDate, locale) as never,
      message: null,
      baseVersionId: null,
      force: false,
    });
    row = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(meetings)
        .values({ projectId: project.id, agendaPageId: page.id, title, meetingDate: input.meetingDate, createdBy: ctx.userId })
        .returning();
      if (!inserted) throw new ValidationError("Meeting could not be created");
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
  // Read back outside the rollback scope: the meeting now exists, so a failing
  // read must never archive the agenda page it points at.
  return getMeeting(ctx, workspaceId, row.id);
}

/**
 * Keep the agenda page in step with meeting renames / date changes, best
 * effort: only when the caller can edit the page, and only the mechanical
 * bits (page title; the skeleton's leading date paragraph when untouched).
 * User-edited agenda content beyond that is never overwritten.
 */
async function syncAgendaPage(
  ctx: Ctx,
  workspaceId: string,
  meeting: MeetingRow,
  changes: { title?: string; meetingDate?: string },
): Promise<void> {
  const agendaRows = await loadAgendaRows([meeting.agendaPageId]);
  const row = agendaRows.get(meeting.agendaPageId);
  if (!row || agendaMissing(row)) return;
  try {
    if (changes.title !== undefined && changes.title !== row.title) {
      await renamePage(ctx, workspaceId, row.spaceKey, row.pageId, changes.title);
    }
  } catch {
    // No page-edit access: the meeting title still updates; the page keeps its old title.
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
    } catch {
      // Best effort only (see above).
    }
  }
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
  assertCan(ctx, "issue:edit", { workspaceId, projectId: meeting.projectId });
  const agendaRows = await loadAgendaRows([meeting.agendaPageId]);
  if (!agendaMissing(agendaRows.get(meeting.agendaPageId))) {
    throw new ValidationError("This meeting already has an agenda page", { agenda: "exists" });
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
      throw new ConflictError("This meeting's agenda was recreated by someone else. Reload to see it.");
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
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCan(ctx, "issue:edit", { workspaceId, projectId: meeting.projectId });
  const attendeeIds = input.attendeeIds !== undefined ? await validateAttendees(workspaceId, input.attendeeIds) : null;
  const expected = input.expectedUpdatedAt ? new Date(input.expectedUpdatedAt) : null;
  await db.transaction(async (tx) => {
    // Lock the row so the marker check and the write are one step: two editors cannot both pass it.
    const [locked] = await tx
      .select({ updatedAt: meetings.updatedAt })
      .from(meetings)
      .where(eq(meetings.id, meeting.id))
      .limit(1)
      .for("update");
    if (!locked) throw new NotFoundError("Meeting not found");
    // Millisecond precision: the marker round-trips through a JS Date.
    if (expected && locked.updatedAt.getTime() !== expected.getTime()) {
      throw new ConflictError(
        "This meeting changed while you were editing. Your text is still here — reload to see the other change, then save again.",
      );
    }
    const patch: Partial<MeetingRow> = {};
    if (input.title !== undefined) patch.title = input.title.trim();
    if (input.meetingDate !== undefined) patch.meetingDate = input.meetingDate;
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
    }
    // An attendee-only change never touches the meetings row, so bump the marker explicitly.
    if (Object.keys(patch).length > 0 || attendeesChanged) {
      await tx
        .update(meetings)
        .set({ ...patch, updatedAt: sql`now()` })
        .where(eq(meetings.id, meeting.id));
    }
  });
  if (input.title !== undefined || input.meetingDate !== undefined) {
    await syncAgendaPage(ctx, workspaceId, meeting, { title: input.title?.trim(), meetingDate: input.meetingDate });
  }
  return getMeeting(ctx, workspaceId, meeting.id);
}

export async function addActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; label: string },
): Promise<MeetingDetailView> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCan(ctx, "issue:edit", { workspaceId, projectId: meeting.projectId });
  await db.insert(meetingActionItems).values({ meetingId: meeting.id, label: input.label.trim() });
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
  assertCan(ctx, "issue:edit", { workspaceId, projectId: meeting.projectId });
  await db.transaction(async (tx) => {
    const item = await lockOpenActionItem(tx, meeting.id, input.actionItemId);
    await tx.update(meetingActionItems).set({ label: input.label.trim() }).where(eq(meetingActionItems.id, item.id));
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
  assertCan(ctx, "issue:edit", { workspaceId, projectId: meeting.projectId });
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
  if (!item) throw new NotFoundError("Action item not found");
  if (item.issueId) {
    throw new ValidationError("Converted action items can't be changed", { actionItem: "converted" });
  }
  return item;
}

/**
 * One-click conversion: create the issue in the meeting's project and stamp
 * the item. The item row is locked (SELECT ... FOR UPDATE) across the nested
 * create() transaction, so concurrent double-submits serialize: the second
 * caller unblocks only after the first stamps issueId and returns the same
 * issue instead of creating a duplicate.
 */
export async function createIssueFromActionItem(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; actionItemId: string },
): Promise<MeetingDetailView> {
  const { meeting, projectKey } = await meetingById(ctx, workspaceId, input.meetingId);
  await db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(meetingActionItems)
      .where(and(eq(meetingActionItems.id, input.actionItemId), eq(meetingActionItems.meetingId, meeting.id)))
      .limit(1)
      .for("update");
    if (!item) throw new NotFoundError("Action item not found");
    if (item.issueId) return;
    const created = await create(ctx, workspaceId, { projectKey, title: item.label });
    await tx.update(meetingActionItems).set({ issueId: created.id }).where(eq(meetingActionItems.id, item.id));
  });
  return getMeeting(ctx, workspaceId, meeting.id);
}
