import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
import { pageVersions } from "@/db/schema/wiki";
import type { Ctx } from "@/lib/permissions/can";
import type { MeetingRow } from "./access";
import { agendaSkeleton, loadAgendaRows, resolveAgendas } from "./agenda";
import type { MeetingSeriesLink, MeetingSeriesView } from "./types";

const linkColumns = { id: meetings.id, title: meetings.title, meetingDate: meetings.meetingDate };

/** The meeting this one follows. Scoped to the workspace like every other meeting read. */
async function previousLink(workspaceId: string, previousMeetingId: string | null): Promise<MeetingSeriesView["previous"]> {
  if (!previousMeetingId) return null;
  const [row] = await db
    .select({ ...linkColumns, outcomes: meetings.outcomes })
    .from(meetings)
    .where(and(eq(meetings.id, previousMeetingId), eq(meetings.workspaceId, workspaceId)))
    .limit(1);
  return row ?? null;
}

/** The meeting created from this one, if any (the column is unique, so there is at most one). */
export async function nextLink(workspaceId: string, meetingId: string): Promise<MeetingSeriesLink | null> {
  const [row] = await db
    .select(linkColumns)
    .from(meetings)
    .where(and(eq(meetings.previousMeetingId, meetingId), eq(meetings.workspaceId, workspaceId)))
    .limit(1);
  return row ?? null;
}

/**
 * Neighbouring live occurrences of a repeating meeting. They are found by the shared agenda page,
 * which stays with the series when "this and following" splits its rule.
 */
async function occurrenceLinks(workspaceId: string, meeting: MeetingRow): Promise<MeetingSeriesView> {
  const here = sql`(${meeting.meetingDate}::date, ${meeting.id}::uuid)`;
  const siblings = and(eq(meetings.workspaceId, workspaceId), eq(meetings.agendaPageId, meeting.agendaPageId), isNull(meetings.archivedAt));
  const [[previous], [next]] = await Promise.all([
    db
      .select({ ...linkColumns, outcomes: meetings.outcomes })
      .from(meetings)
      .where(and(siblings, sql`(${meetings.meetingDate}, ${meetings.id}) < ${here}`))
      .orderBy(desc(meetings.meetingDate), desc(meetings.id))
      .limit(1),
    db
      .select(linkColumns)
      .from(meetings)
      .where(and(siblings, sql`(${meetings.meetingDate}, ${meetings.id}) > ${here}`))
      .orderBy(asc(meetings.meetingDate), asc(meetings.id))
      .limit(1),
  ]);
  return { previous: previous ?? null, next: next ?? null };
}

export async function loadSeriesLinks(workspaceId: string, meeting: MeetingRow): Promise<MeetingSeriesView> {
  if (meeting.recurrenceId) return occurrenceLinks(workspaceId, meeting);
  const [previous, next] = await Promise.all([previousLink(workspaceId, meeting.previousMeetingId), nextLink(workspaceId, meeting.id)]);
  return { previous, next };
}

type Block = { type?: string; attrs?: { level?: number }; content?: { text?: unknown }[] };

/**
 * The agenda of a follow-up meeting: the previous page's headings (plain text only, never the notes).
 * Returns the standard skeleton when copying could show them to a wider audience: the caller cannot
 * view the source, the source page is restricted, or the new page goes into another space.
 */
export async function followUpAgenda(
  ctx: Ctx,
  workspaceId: string,
  source: MeetingRow,
  target: { spaceKey: string; meetingDate: string; locale: string },
) {
  const skeleton = agendaSkeleton(target.meetingDate, target.locale);
  const rows = await loadAgendaRows([source.agendaPageId]);
  const page = rows.get(source.agendaPageId);
  if (!page || page.spaceKey !== target.spaceKey || !page.inheritSpaceAccess) return skeleton;
  const access = (await resolveAgendas(ctx, workspaceId, rows, [page.pageId], false)).get(page.pageId);
  if (access?.state !== "ok") return skeleton;

  const [latest] = await db
    .select({ contentJson: pageVersions.contentJson })
    .from(pageVersions)
    .where(eq(pageVersions.pageId, page.pageId))
    .orderBy(desc(pageVersions.versionNumber))
    .limit(1);
  const blocks = (latest?.contentJson as { content?: Block[] } | undefined)?.content ?? [];
  const headings = blocks.flatMap((block) => {
    if (block.type !== "heading") return [];
    const text = (block.content ?? []).map((node) => (typeof node.text === "string" ? node.text : "")).join("");
    if (!text.trim()) return [];
    return [{ type: "heading", attrs: { level: block.attrs?.level ?? 2 }, content: [{ type: "text", text }] }, { type: "paragraph" }];
  });
  const [dateLine] = skeleton.content;
  return headings.length > 0 && dateLine ? { ...skeleton, content: [dateLine, ...headings] } : skeleton;
}
