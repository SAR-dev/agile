import { and, desc, eq, ilike, isNull, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { meetings as MT } from "@/db/schema/meetings";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { pages as PG, pageVersions as PV, spaceMembers as SM, spaces as SP } from "@/db/schema/wiki";
import { ticketTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { likePattern } from "@/lib/like";
import { assertCan, type Ctx, can, isOwnerIn } from "@/lib/permissions/can";
import { projectVisibleSql } from "@/lib/permissions/project-sql";
import { avatarSrc } from "@/lib/profile/avatar";
import { ms } from "@/lib/tickets/cursor-sql";
import { ticketKeyMatchSql } from "@/lib/tickets/key-match";
import { cursorFromRow, decodeTicketCursor, encodeTicketCursor, parseTicketSort, type TicketSort } from "@/lib/tickets/pagination";
import { formatTicketKey } from "@/lib/utils";
import { buildPagePaths } from "@/lib/wiki/paths";
import { verificationStateFor } from "@/lib/wiki/verification-state";
import type { StatusCategory } from "@/lib/workspaces/statuses";
import { typesByKey } from "@/lib/workspaces/ticket-types";
import { parsedConditions } from "./conditions";
import { parseSearchQuery } from "./query";
import { highlightTerms, type SnippetPart, snippetPartsOf } from "./snippet";

/** URL-driven filters shared by the search page and the command palette. */
export type SearchFilters = {
  /** Project key, for example `ENG`. */
  project?: string;
  /** Space key, for example `ENG`. */
  space?: string;
  type?: string;
  status?: string;
  /** User id of the assignee. */
  assignee?: string;
};

export type SearchInput = {
  q?: string;
  filters?: SearchFilters;
  ticketLimit?: number;
  pageLimit?: number;
  meetingLimit?: number;
  /** Server sort (A2b): "relevance" (default) or an ticket sort; cursor paginates in that order. */
  sort?: string;
  cursor?: string;
  /** Run the two count(*) queries for "Showing X of N" (search page). The palette passes false. */
  includeCounts?: boolean;
  /** Select body text for snippets. The palette passes false (it discards snippets). */
  includeSnippets?: boolean;
};

export type TicketHit = {
  id: string;
  projectKey: string;
  number: number;
  key: string;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  /** Ticket type key (stable slug). */
  type: string;
  typeName: string;
  typeColor: string;
  assignee: { id: string; name: string; avatarUrl?: string | null } | null;
  projectName: string;
  snippet: string;
  /** Highlight segmentation of `snippet` for the query's free-text terms (plain text parts). */
  snippetParts: SnippetPart[];
  updatedAt: Date;
};

export type PageHit = {
  id: string;
  title: string;
  spaceKey: string;
  spaceName: string;
  /** Ancestor titles joined with ` / `; empty for a top-level page. */
  path: string;
  snippet: string;
  snippetParts: SnippetPart[];
  editor: string | null;
  updatedAt: Date;
  /** Verification freshness (C1), rendered as a badge in search results. */
  verificationState: import("@/lib/wiki/verification-state").VerificationState;
};

export type MeetingHit = {
  id: string;
  title: string;
  meetingDate: string;
  startsAt: string | null;
  /** Optional project tag: display only, never an access boundary. */
  projectKey: string | null;
  projectName: string | null;
  snippet: string;
  snippetParts: SnippetPart[];
  updatedAt: Date;
};

/** Command palette payload: search hits plus the boot data the palette and create dialog need. */
export type PaletteData = {
  workspaceId: string;
  projects: { id: string; key: string; name: string; iconKey: string | null }[];
  people: { id: string; name: string; deactivated?: boolean }[];
  firstProjectKey: string | null;
  tickets: { id: string; key: string; title: string; status: string }[];
  pages: { id: string; title: string; spaceKey: string }[];
  meetings: { id: string; title: string; projectKey: string | null; meetingDate: string }[];
};

const MAX_TERMS = 8;
const MAX_TERM_LENGTH = 40;
const SNIPPET_LENGTH = 160;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sanitize a user query into tsquery lexemes (letters/digits only, prefix matched). */
function toTerms(q: string): string[] {
  return q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, MAX_TERMS)
    .map((word) => word.slice(0, MAX_TERM_LENGTH));
}

function tsQuerySql(q: string): string | null {
  const terms = toTerms(q);
  return terms.length > 0 ? terms.map((term) => `${term}:*`).join(" & ") : null;
}

/**
 * Match on the generated `search_vector`, a title or body substring, or a full
 * ticket key (`ENG-42`). The substring branches are what make Japanese work:
 * the `simple` configuration cannot segment it into words.
 */
function ticketMatchSql(q: string): SQL | undefined {
  const tsq = tsQuerySql(q);
  const parts: SQL[] = [];
  if (tsq) parts.push(sql`${I}."search_vector" @@ to_tsquery('simple', ${tsq})`);
  parts.push(ilike(I.title, likePattern(q)), ilike(I.descriptionText, likePattern(q)));
  // `or` drops the key branch when the term is not a ticket key.
  return or(...parts, ticketKeyMatchSql(q));
}

/** Key matches rank above title matches, which rank above body-only matches. */
function ticketRankSql(q: string): SQL {
  const tsq = tsQuerySql(q);
  const title = ilike(I.title, likePattern(q));
  const key = ilike(sql`${P.key} || '-' || ${I.number}::text`, likePattern(q));
  const body = ilike(I.descriptionText, likePattern(q));
  const fts = tsq ? sql`${I}."search_vector" @@ to_tsquery('simple', ${tsq})` : sql`false`;
  const rank = tsq ? sql`ts_rank(${I}."search_vector", to_tsquery('simple', ${tsq}))` : sql`0`;
  return sql`(CASE WHEN ${key} THEN 4 ELSE 0 END + CASE WHEN ${title} THEN 2 ELSE 0 END + CASE WHEN ${body} THEN 1 ELSE 0 END + CASE WHEN ${fts} THEN ${rank} ELSE 0 END)`;
}

function pageMatchSql(q: string): SQL | undefined {
  const tsq = tsQuerySql(q);
  const parts: SQL[] = [];
  if (tsq) parts.push(sql`${PG}."search_vector" @@ to_tsquery('simple', ${tsq})`);
  parts.push(ilike(PG.title, likePattern(q)), ilike(PG.contentText, likePattern(q)));
  return or(...parts);
}

function pageRankSql(q: string): SQL {
  const tsq = tsQuerySql(q);
  const title = ilike(PG.title, likePattern(q));
  const body = ilike(PG.contentText, likePattern(q));
  const fts = tsq ? sql`${PG}."search_vector" @@ to_tsquery('simple', ${tsq})` : sql`false`;
  const rank = tsq ? sql`ts_rank(${PG}."search_vector", to_tsquery('simple', ${tsq}))` : sql`0`;
  return sql`(CASE WHEN ${title} THEN 2 ELSE 0 END + CASE WHEN ${body} THEN 1 ELSE 0 END + CASE WHEN ${fts} THEN ${rank} ELSE 0 END)`;
}

function snippetOf(text: string | null, needle: string): string {
  const flat = (text ?? "").replace(/\s+/g, " ").trim();
  if (!flat) return "";
  const at = needle ? flat.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  if (at < 0) return flat.slice(0, SNIPPET_LENGTH);
  const start = Math.max(0, at - 60);
  return `${start > 0 ? "…" : ""}${flat.slice(start, start + SNIPPET_LENGTH)}${start + SNIPPET_LENGTH < flat.length ? "…" : ""}`;
}

function limitOf(value: number | undefined, fallback: number): number {
  return Math.min(Math.max(value ?? fallback, 1), 50);
}

/**
 * Workspace-scoped full-text search across tickets and wiki pages.
 * Uses the generated `search_vector` columns (GIN indexed) with a substring
 * fallback on title and body so partial words and Japanese match (trigram
 * indexed). Pages are filtered by space access.
 */
export async function globalSearch(
  ctx: Ctx,
  workspaceId: string,
  input: SearchInput = {},
): Promise<{
  tickets: TicketHit[];
  pages: PageHit[];
  meetings: MeetingHit[];
  ticketTotal: number;
  pageTotal: number;
  nextTicketCursor: string | null;
}> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const q = (input.q ?? "").trim();
  const parsed = parseSearchQuery(q);
  const text = parsed.text;
  const filters = input.filters ?? {};
  const owner = isOwnerIn(ctx, workspaceId);
  const canViewMeetings = can(ctx, "meeting:view", { workspaceId });

  const ticketConditions: (SQL | undefined)[] = [
    eq(P.workspaceId, workspaceId),
    isNull(P.archivedAt),
    isNull(I.deletedAt),
    eq(I.inTriage, false),
  ];
  // Restricted projects (Phase 11) stay invisible to unlisted members.
  if (!owner) {
    ticketConditions.push(projectVisibleSql(I.projectId, ctx.userId));
  }
  if (text) ticketConditions.push(ticketMatchSql(text));
  ticketConditions.push(...(await parsedConditions(ctx, workspaceId, parsed)));
  if (filters.project) ticketConditions.push(eq(P.key, filters.project));
  if (filters.type) {
    const byKey = await typesByKey(workspaceId);
    const found = byKey.get(filters.type);
    ticketConditions.push(found ? eq(I.typeId, found.id) : sql`false`);
  }
  if (filters.status) {
    ticketConditions.push(eq(ST.key, filters.status));
  }
  if (filters.assignee && UUID.test(filters.assignee)) ticketConditions.push(eq(I.assigneeId, filters.assignee));

  // Server sort + cursor (A2b): relevance stays the default FTS order; any
  // explicit sort pages deterministically by (sort key, updatedAt, id).
  const requestedSort = input.sort && input.sort !== "relevance" ? parseTicketSort(input.sort) : null;
  const effectiveSort: TicketSort | null = requestedSort === "rank" ? "updated" : requestedSort;
  if (effectiveSort && input.cursor) {
    const cursor = decodeTicketCursor(input.cursor, effectiveSort);
    if (!cursor) throw new ValidationError("Invalid pagination cursor", { cursor: "invalid" });
    const prioExpr = sql`case ${I.priority} when 'highest' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 when 'lowest' then 4 else 2 end`;
    if (effectiveSort === "updated")
      ticketConditions.push(sql`(${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`);
    else if (effectiveSort === "created")
      ticketConditions.push(sql`(${ms(I.createdAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`);
    else if (effectiveSort === "due")
      ticketConditions.push(
        cursor.due === null
          ? sql`(${I.dueDate} is null and (${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid))`
          : sql`(${I.dueDate} > ${cursor.due} or (${I.dueDate} = ${cursor.due} and (${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)) or ${I.dueDate} is null)`,
      );
    else if (effectiveSort === "priority")
      ticketConditions.push(
        sql`(${prioExpr} > ${cursor.prio ?? 2} or (${prioExpr} = ${cursor.prio ?? 2} and (${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)))`,
      );
  }

  const pageConditions: (SQL | undefined)[] = [
    eq(SP.workspaceId, workspaceId),
    isNull(SP.archivedAt),
    isNull(PG.deletedAt),
    isNull(PG.archivedAt),
  ];
  if (!owner) {
    // Inherited pages follow space access; restricted pages need a grant row.
    pageConditions.push(
      sql`((${PG.inheritSpaceAccess} AND coalesce(${SM.access}, ${SP.defaultAccess}) <> 'none') OR EXISTS (SELECT 1 FROM "page_permissions" pp WHERE pp.page_id = ${PG.id} AND pp.user_id = ${ctx.userId} AND pp.access <> 'none'))`,
    );
  }
  if (q) pageConditions.push(pageMatchSql(q));
  if (filters.space) pageConditions.push(eq(SP.key, filters.space));

  // Meetings are workspace-level: scope by the meeting's own workspace, never through its optional project tag.
  // Every member who may view meetings sees every meeting, including ones tagged to a restricted project.
  const meetingConditions: (SQL | undefined)[] = [eq(MT.workspaceId, workspaceId), isNull(MT.archivedAt)];
  if (text) {
    meetingConditions.push(
      or(
        ilike(MT.title, likePattern(text)),
        ilike(MT.outcomes, likePattern(text)),
        sql`exists (select 1 from "meeting_action_items" mai where mai.meeting_id = ${MT.id} and mai.label ilike ${likePattern(text)})`,
      ),
    );
  }
  if (filters.project) meetingConditions.push(eq(P.key, filters.project));

  const ticketOrder =
    effectiveSort === null
      ? text
        ? [ticketRankSql(text), sql`${ms(I.updatedAt)} desc`]
        : [sql`${ms(I.updatedAt)} desc`]
      : effectiveSort === "created"
        ? [sql`${ms(I.createdAt)} desc`, desc(I.id)]
        : effectiveSort === "due"
          ? [sql`${I.dueDate} asc nulls last`, sql`${ms(I.updatedAt)} desc`, desc(I.id)]
          : effectiveSort === "priority"
            ? [
                sql`case ${I.priority} when 'highest' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 when 'lowest' then 4 else 2 end asc`,
                sql`${ms(I.updatedAt)} desc`,
                desc(I.id),
              ]
            : [sql`${ms(I.updatedAt)} desc`, desc(I.id)];
  const ticketLimit = limitOf(input.ticketLimit, 20);
  const pageOrder = q ? [pageRankSql(q), desc(PG.updatedAt)] : [desc(PG.updatedAt)];

  const [ticketRows, pageRows] = await Promise.all([
    db
      .select({
        id: I.id,
        number: I.number,
        title: I.title,
        status: ST.key,
        statusName: ST.name,
        category: ST.category,
        type: IT.key,
        typeName: IT.name,
        typeColor: IT.color,
        assigneeId: I.assigneeId,
        updatedAt: I.updatedAt,
        createdAt: I.createdAt,
        dueDate: I.dueDate,
        priority: I.priority,
        rank: I.rank,
        descriptionText: input.includeSnippets === false ? sql<string | null>`null` : I.descriptionText,
        projectKey: P.key,
        projectName: P.name,
        assigneeName: U.name,
        assigneeAvatarKey: U.avatarKey,
      })
      .from(I)
      .innerJoin(P, eq(I.projectId, P.id))
      .innerJoin(ST, eq(ST.id, I.statusId))
      .innerJoin(IT, eq(IT.id, I.typeId))
      .leftJoin(S, eq(S.id, I.sprintId))
      .leftJoin(U, eq(U.id, I.assigneeId))
      .where(and(...ticketConditions))
      .orderBy(...ticketOrder)
      .limit(effectiveSort ? ticketLimit + 1 : ticketLimit),
    db
      .select({
        id: PG.id,
        title: PG.title,
        parentId: PG.parentId,
        updatedAt: PG.updatedAt,
        contentText: input.includeSnippets === false ? sql<string | null>`null` : PG.contentText,
        spaceKey: SP.key,
        spaceName: SP.name,
        editorName: U.name,
        verifiedAt: PG.verifiedAt,
        reviewDueOn: PG.reviewDueOn,
      })
      .from(PG)
      .innerJoin(SP, eq(PG.spaceId, SP.id))
      .leftJoin(SM, and(eq(SM.spaceId, SP.id), eq(SM.userId, ctx.userId)))
      .leftJoin(PV, eq(PG.currentVersionId, PV.id))
      .leftJoin(U, eq(U.id, sql`coalesce(${PV.authorId}, ${PG.createdBy})`))
      .where(and(...pageConditions))
      .orderBy(...pageOrder)
      .limit(limitOf(input.pageLimit, 20)),
  ]);

  // Meetings have no status, assignee, type, labels, sprint, etc., so a search narrowed by any ticket-only
  // filter (URL filter or a `status:done`-style token) must not list them as if they matched it.
  const ticketOnlySearch =
    Boolean(filters.status || filters.assignee || filters.type) ||
    Boolean(
      parsed.ticketKey ||
        parsed.assignee ||
        parsed.status ||
        parsed.category ||
        parsed.labels.length > 0 ||
        parsed.sprint ||
        parsed.type ||
        parsed.release ||
        parsed.component ||
        parsed.parent ||
        parsed.due ||
        parsed.fields.length > 0,
    );
  const meetingRows =
    text && !ticketOnlySearch && canViewMeetings
      ? await db
          .select({
            id: MT.id,
            title: MT.title,
            meetingDate: MT.meetingDate,
            startsAt: MT.startsAt,
            outcomes: MT.outcomes,
            updatedAt: MT.updatedAt,
            projectKey: P.key,
            projectName: P.name,
            matchedLabel: sql<
              string | null
            >`(select label from "meeting_action_items" mai where mai.meeting_id = ${MT.id} and mai.label ilike ${likePattern(text)} order by mai.created_at limit 1)`,
          })
          .from(MT)
          .leftJoin(P, eq(MT.projectId, P.id))
          .where(and(...meetingConditions))
          .orderBy(sql`case when ${ilike(MT.title, likePattern(text))} then 0 else 1 end`, desc(MT.meetingDate), desc(MT.updatedAt))
          .limit(limitOf(input.meetingLimit, 20))
      : [];

  // Honest totals for "Showing X of N" (A2a): same conditions, no window.
  // Skipped when the caller does not display totals (command palette).
  const includeCounts = input.includeCounts !== false;
  const [ticketCountRows, pageCountRows] = includeCounts
    ? await Promise.all([
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(I)
          .innerJoin(P, eq(I.projectId, P.id))
          .innerJoin(ST, eq(ST.id, I.statusId))
          .leftJoin(S, eq(S.id, I.sprintId))
          .where(and(...ticketConditions)),
        db
          .select({ value: sql<number>`count(*)::int` })
          .from(PG)
          .innerJoin(SP, eq(PG.spaceId, SP.id))
          .leftJoin(SM, and(eq(SM.spaceId, SP.id), eq(SM.userId, ctx.userId)))
          .where(and(...pageConditions)),
      ])
    : [[{ value: 0 }], [{ value: 0 }]];

  const paths = await buildPagePaths(
    ctx,
    workspaceId,
    pageRows.map((row) => ({ id: row.id, title: row.title, parentId: row.parentId })),
  );

  const pageTicketRows = effectiveSort ? ticketRows.slice(0, ticketLimit) : ticketRows;
  const lastTicketRow = pageTicketRows.at(-1);
  const nextTicketCursor =
    effectiveSort && ticketRows.length > ticketLimit && lastTicketRow
      ? encodeTicketCursor(cursorFromRow(effectiveSort, lastTicketRow))
      : null;

  const terms = highlightTerms(text);
  return {
    tickets: pageTicketRows.map((row) => {
      const snippet = snippetOf(row.descriptionText, text);
      return {
        id: row.id,
        projectKey: row.projectKey,
        number: row.number,
        key: formatTicketKey(row.projectKey, row.number),
        title: row.title,
        status: row.status,
        statusName: row.statusName,
        category: row.category,
        type: row.type,
        typeName: row.typeName,
        typeColor: row.typeColor,
        assignee:
          row.assigneeId && row.assigneeName
            ? { id: row.assigneeId, name: row.assigneeName, avatarUrl: avatarSrc(row.assigneeId, row.assigneeAvatarKey) }
            : null,
        projectName: row.projectName,
        snippet,
        snippetParts: snippetPartsOf(snippet, terms),
        updatedAt: row.updatedAt,
      };
    }),
    pages: pageRows.map((row) => {
      const snippet = snippetOf(row.contentText, q);
      return {
        id: row.id,
        title: row.title,
        spaceKey: row.spaceKey,
        spaceName: row.spaceName,
        path: paths.get(row.id) ?? "",
        snippet,
        snippetParts: snippetPartsOf(snippet, terms),
        editor: row.editorName,
        updatedAt: row.updatedAt,
        verificationState: verificationStateFor({ verifiedAt: row.verifiedAt, reviewDueOn: row.reviewDueOn, updatedAt: row.updatedAt }),
      };
    }),
    meetings: meetingRows.map((row) => {
      const snippet = snippetOf(row.matchedLabel ?? row.outcomes, text);
      return {
        id: row.id,
        title: row.title,
        meetingDate: row.meetingDate,
        startsAt: row.startsAt?.toISOString() ?? null,
        projectKey: row.projectKey,
        projectName: row.projectName,
        snippet,
        snippetParts: snippetPartsOf(snippet, terms),
        updatedAt: row.updatedAt,
      };
    }),
    ticketTotal: ticketCountRows[0]?.value ?? 0,
    pageTotal: pageCountRows[0]?.value ?? 0,
    nextTicketCursor,
  };
}
