import { and, asc, desc, eq, inArray, isNull, lt, ne, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { pageDrafts, pages, pageVersions } from "@/db/schema/wiki";
import { statuses as ST } from "@/db/schema/workspaces";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { can } from "@/lib/permissions/can";
import { ticketRefsFromJson } from "@/lib/wiki/content";
import { publish } from "@/lib/wiki/drafts";
import { assertCanEditMeeting, assertNotArchived, type MeetingRow, meetingById } from "./access";
import { loadAgendaRows, resolveAgendas } from "./agenda";
import { appendAgendaTopics, type TopicChip } from "./agenda-topics";
import type { AddAgendaTopicsInput } from "./schemas";
import type { AgendaSuggestionsView, SuggestedTopic } from "./types";

const GROUP_LIMIT = 10;
/** Read more than shown, so tickets already in the agenda do not empty a group. */
const CANDIDATES = 100;
/** "Recently done" window for a meeting without a previous one. */
const RECENT_DAYS = 14;

/** The meeting's project, only when the viewer can see its tickets (restricted and archived projects included). */
async function visibleProject(ctx: Ctx, workspaceId: string, meeting: MeetingRow) {
  if (!meeting.projectId) return null;
  const [project] = await db
    .select({ id: P.id, key: P.key, restricted: P.restricted })
    .from(P)
    .where(and(eq(P.id, meeting.projectId), eq(P.workspaceId, workspaceId)))
    .limit(1);
  return project && can(ctx, "ticket:view", { workspaceId, projectId: project.id }) ? project : null;
}

/** The agenda page when it is live and the viewer can edit it, with the published content. */
async function editableAgenda(ctx: Ctx, workspaceId: string, meeting: MeetingRow) {
  const rows = await loadAgendaRows([meeting.agendaPageId]);
  const resolved = (await resolveAgendas(ctx, workspaceId, rows, [meeting.agendaPageId], true)).get(meeting.agendaPageId);
  if (resolved?.state !== "ok" || !resolved.agenda?.canEdit) return null;
  const [current] = await db
    .select({ title: pages.title, versionId: pages.currentVersionId, contentJson: pageVersions.contentJson })
    .from(pages)
    .innerJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .where(eq(pages.id, meeting.agendaPageId))
    .limit(1);
  return current ? { ...current, spaceKey: resolved.agenda.spaceKey } : null;
}

/** "Recently done" means since the previous meeting of the series, else the last two weeks. */
async function recentSince(workspaceId: string, meeting: MeetingRow, today: string): Promise<string> {
  if (meeting.previousMeetingId) {
    const [previous] = await db
      .select({ date: meetings.meetingDate })
      .from(meetings)
      .where(and(eq(meetings.id, meeting.previousMeetingId), eq(meetings.workspaceId, workspaceId)))
      .limit(1);
    if (previous) return previous.date;
  }
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - RECENT_DAYS);
  return date.toISOString().slice(0, 10);
}

/**
 * Tickets worth discussing in a project-tagged meeting, grouped Blocked, Overdue and Recently done.
 * A ticket appears in the first group that matches, and not at all once the agenda references it.
 * Null when there is nothing to offer: no visible project, no editable agenda, or an archived meeting.
 */
export async function getAgendaSuggestions(
  ctx: Ctx,
  workspaceId: string,
  meetingId: string,
  opts: { today: string; timeZone: string },
): Promise<AgendaSuggestionsView | null> {
  const { meeting } = await meetingById(ctx, workspaceId, meetingId);
  if (meeting.archivedAt || !can(ctx, "meeting:edit", { workspaceId })) return null;
  const project = await visibleProject(ctx, workspaceId, meeting);
  if (!project) return null;
  const agenda = await editableAgenda(ctx, workspaceId, meeting);
  if (!agenda) return null;

  const since = await recentSince(workspaceId, meeting, opts.today);
  const find = (condition: SQL | undefined, order: SQL) =>
    db
      .select({ number: I.number, title: I.title })
      .from(I)
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(and(eq(I.projectId, project.id), isNull(I.deletedAt), eq(I.inTriage, false), condition))
      .orderBy(order, asc(I.number))
      .limit(CANDIDATES);
  // Same rule as the board's "blocked" badge: a blocker that is done or deleted no longer blocks.
  const hasOpenBlocker = sql`exists (
    select 1 from ticket_links l
    join tickets b on b.id = l.source_ticket_id and b.deleted_at is null
    join statuses bs on bs.id = b.status_id and bs.category <> 'done'
    join projects bp on bp.id = b.project_id and bp.workspace_id = ${workspaceId}
    where l.target_ticket_id = ${I.id} and l.type = 'blocks'
  )`;
  const [blocked, overdue, done] = await Promise.all([
    find(and(ne(ST.category, "done"), hasOpenBlocker), sql`${I.dueDate} asc nulls last`),
    find(and(ne(ST.category, "done"), lt(I.dueDate, opts.today)), asc(I.dueDate).getSQL()),
    find(
      and(eq(ST.category, "done"), sql`(${I.resolvedAt} at time zone ${opts.timeZone})::date >= ${since}::date`),
      desc(I.resolvedAt).getSQL(),
    ),
  ]);

  const seen = new Set(
    ticketRefsFromJson(agenda.contentJson)
      .filter((ref) => ref.projectKey === project.key)
      .map((ref) => ref.number),
  );
  const take = (rows: { number: number; title: string }[]): SuggestedTopic[] => {
    const out: SuggestedTopic[] = [];
    for (const row of rows) {
      if (out.length === GROUP_LIMIT) break;
      if (seen.has(row.number)) continue;
      seen.add(row.number);
      out.push({ number: row.number, key: `${project.key}-${row.number}`, title: row.title });
    }
    return out;
  };
  return {
    // Only a restricted project is narrower than the workspace, so only then can the page show titles to more people.
    widerAudience: project.restricted,
    blocked: take(blocked),
    overdue: take(overdue),
    done: take(done),
  };
}

/** Publish the picked tickets as ticket links in the agenda section of the meeting's agenda page. */
export async function addAgendaTopics(
  ctx: Ctx,
  workspaceId: string,
  input: Omit<AddAgendaTopicsInput, "workspaceId">,
): Promise<{ added: number; conflict: boolean }> {
  const { meeting } = await meetingById(ctx, workspaceId, input.meetingId);
  assertCanEditMeeting(ctx, workspaceId);
  assertNotArchived(meeting);
  const project = await visibleProject(ctx, workspaceId, meeting);
  if (!project) throw new NotFoundError("Ticket not found");
  const agenda = await editableAgenda(ctx, workspaceId, meeting);
  if (!agenda) throw new ForbiddenError("Forbidden");
  if (project.restricted && !input.confirmedAudience) {
    throw new ValidationError({ key: "meetings.audienceNotConfirmed" }, { confirmedAudience: "required" });
  }

  const numbers = [...new Set(input.ticketNumbers)];
  const rows = await db
    .select({ number: I.number, title: I.title, category: ST.category })
    .from(I)
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(and(eq(I.projectId, project.id), inArray(I.number, numbers), isNull(I.deletedAt)));
  if (rows.length !== numbers.length) throw new NotFoundError("Ticket not found");

  // Publishing clears the publisher's own draft of the page, which would lose unsaved writing.
  const [draft] = await db
    .select({ pageId: pageDrafts.pageId })
    .from(pageDrafts)
    .where(and(eq(pageDrafts.pageId, meeting.agendaPageId), eq(pageDrafts.userId, ctx.userId)))
    .limit(1);
  if (draft) throw new ConflictError({ key: "meetings.agendaHasDraft" });

  const referenced = new Set(
    ticketRefsFromJson(agenda.contentJson)
      .filter((ref) => ref.projectKey === project.key)
      .map((ref) => ref.number),
  );
  const chips: TopicChip[] = numbers.flatMap((number) => {
    const row = rows.find((candidate) => candidate.number === number);
    if (!row || referenced.has(number)) return [];
    const status = row.category === "done" ? "done" : row.category === "doing" ? "in_progress" : "todo";
    return [{ type: "ticket", attrs: { projectKey: project.key, number, title: row.title, status } }];
  });
  if (chips.length === 0) return { added: 0, conflict: false };

  const result = await publish(ctx, workspaceId, agenda.spaceKey, meeting.agendaPageId, {
    title: agenda.title,
    contentJson: appendAgendaTopics(agenda.contentJson, chips) as never,
    message: "Added agenda topics",
    baseVersionId: agenda.versionId,
  });
  return { added: chips.length, conflict: result.conflict };
}
