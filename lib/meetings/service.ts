import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I } from "@/db/schema/issues";
import { meetingActionItems, meetingAttendees, meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { pages, pageVersions, spaces } from "@/db/schema/wiki";
import { memberships, statuses as ST } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { create } from "@/lib/issues/create";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import * as projectService from "@/lib/projects/service";
import { publish } from "@/lib/wiki/drafts";
import { archivePage, createPage, renamePage } from "@/lib/wiki/pages";
import { pageWithSpace } from "@/lib/wiki/shared";
import type { CreateMeetingInput, UpdateMeetingInput } from "./schemas";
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

type AgendaRow = { pageId: string; spaceKey: string; title: string; archivedAt: Date | null; deletedAt: Date | null };
export type AgendaState = "ok" | "restricted" | "missing";

async function loadAgendaRows(pageIds: readonly string[]): Promise<Map<string, AgendaRow>> {
  const out = new Map<string, AgendaRow>();
  if (pageIds.length === 0) return out;
  const rows = await db
    .select({ pageId: pages.id, spaceKey: spaces.key, title: pages.title, archivedAt: pages.archivedAt, deletedAt: pages.deletedAt })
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

/**
 * Agenda link only when the caller can actually view the page; the title never
 * leaks through a restricted space. Missing/archived/deleted agendas report
 * "missing" (recreatable); inaccessible ones report "restricted".
 */
async function resolveAgenda(
  ctx: Ctx,
  workspaceId: string,
  row: AgendaRow | undefined,
  withEdit: boolean,
): Promise<{ state: AgendaState; agenda: MeetingAgendaView | null }> {
  if (agendaMissing(row)) return { state: "missing", agenda: null };
  const agendaRow = row as AgendaRow;
  try {
    await pageWithSpace(ctx, workspaceId, agendaRow.spaceKey, agendaRow.pageId, "page:view");
  } catch {
    return { state: "restricted", agenda: null };
  }
  let canEdit = false;
  if (withEdit) {
    try {
      await pageWithSpace(ctx, workspaceId, agendaRow.spaceKey, agendaRow.pageId, "page:edit");
      canEdit = true;
    } catch {
      canEdit = false;
    }
  }
  return { state: "ok", agenda: { pageId: agendaRow.pageId, spaceKey: agendaRow.spaceKey, title: agendaRow.title, canEdit } };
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
  const out: MeetingListItemView[] = [];
  for (const row of rows) {
    const resolved = await resolveAgenda(ctx, workspaceId, agendaRows.get(row.agendaPageId), false);
    out.push(toListItem(row, resolved.agenda, resolved.state, attendees.get(row.id) ?? [], counts.get(row.id) ?? { total: 0, open: 0 }));
  }
  return out;
}

export async function getMeeting(ctx: Ctx, workspaceId: string, meetingId: string): Promise<MeetingDetailView> {
  const { meeting, projectKey } = await meetingById(ctx, workspaceId, meetingId);
  const [attendeesByMeeting, agendaRows] = await Promise.all([
    loadAttendees(workspaceId, [meeting.id]),
    loadAgendaRows([meeting.agendaPageId]),
  ]);
  const resolved = await resolveAgenda(ctx, workspaceId, agendaRows.get(meeting.agendaPageId), true);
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
  try {
    await publish(ctx, workspaceId, input.spaceKey, page.id, {
      title,
      contentJson: agendaSkeleton(input.meetingDate, locale) as never,
      message: null,
      baseVersionId: null,
      force: false,
    });
    const row = await db.transaction(async (tx) => {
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
    return await getMeeting(ctx, workspaceId, row.id);
  } catch (error) {
    // No meeting row survives a failed insert; don't leave its agenda page behind either.
    await archivePage(ctx, workspaceId, input.spaceKey, page.id).catch(() => undefined);
    throw error;
  }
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
    await db.update(meetings).set({ agendaPageId: page.id }).where(eq(meetings.id, meeting.id));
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
  await db.transaction(async (tx) => {
    const patch: Partial<MeetingRow> = {};
    if (input.title !== undefined) patch.title = input.title.trim();
    if (input.meetingDate !== undefined) patch.meetingDate = input.meetingDate;
    if (input.outcomes !== undefined) patch.outcomes = input.outcomes?.trim() ? input.outcomes : null;
    if (Object.keys(patch).length > 0) {
      await tx.update(meetings).set(patch).where(eq(meetings.id, meeting.id));
    }
    if (attendeeIds !== null) {
      await tx.delete(meetingAttendees).where(eq(meetingAttendees.meetingId, meeting.id));
      if (attendeeIds.length > 0) {
        await tx.insert(meetingAttendees).values(attendeeIds.map((userId) => ({ meetingId: meeting.id, userId })));
      }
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
