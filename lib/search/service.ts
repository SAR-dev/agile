import { and, desc, eq, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { pages as PG, pageVersions as PV, spaceMembers as SM, spaces as SP } from "@/db/schema/wiki";
import { assertCan, type Ctx, isOwnerRole } from "@/lib/permissions/can";
import { formatIssueKey } from "@/lib/utils";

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
  issueLimit?: number;
  pageLimit?: number;
};

type IssueRow = typeof I.$inferSelect;

export type IssueHit = {
  id: string;
  projectKey: string;
  number: number;
  key: string;
  title: string;
  status: IssueRow["status"];
  type: IssueRow["type"];
  assignee: { id: string; name: string } | null;
  projectName: string;
  snippet: string;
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
  editor: string | null;
  updatedAt: Date;
};

/** Command palette payload: search hits plus the boot data the palette and create dialog need. */
export type PaletteData = {
  workspaceId: string;
  projects: { key: string; name: string }[];
  people: { id: string; name: string }[];
  firstProjectKey: string | null;
  issues: { id: string; key: string; title: string; status: IssueRow["status"] }[];
  pages: { id: string; title: string; spaceKey: string }[];
};

const ISSUE_TYPES = ["epic", "story", "task", "bug", "subtask"] as const;
const ISSUE_STATUSES = ["todo", "in_progress", "done"] as const;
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

/** Match on the generated `search_vector`, a title substring, or the rendered key (`ENG-42`). */
function issueMatchSql(q: string): SQL | undefined {
  const tsq = tsQuerySql(q);
  const parts: SQL[] = [];
  if (tsq) parts.push(sql`${I}."search_vector" @@ to_tsquery('simple', ${tsq})`);
  parts.push(ilike(I.title, `%${q}%`), ilike(sql`${P.key} || '-' || ${I.number}::text`, `%${q}%`));
  return or(...parts);
}

/** Key matches rank above title matches, which rank above body-only matches. */
function issueRankSql(q: string): SQL {
  const tsq = tsQuerySql(q);
  const title = ilike(I.title, `%${q}%`);
  const key = ilike(sql`${P.key} || '-' || ${I.number}::text`, `%${q}%`);
  const fts = tsq ? sql`${I}."search_vector" @@ to_tsquery('simple', ${tsq})` : sql`false`;
  const rank = tsq ? sql`ts_rank(${I}."search_vector", to_tsquery('simple', ${tsq}))` : sql`0`;
  return sql`(CASE WHEN ${key} THEN 4 ELSE 0 END + CASE WHEN ${title} THEN 2 ELSE 0 END + CASE WHEN ${fts} THEN ${rank} ELSE 0 END)`;
}

function pageMatchSql(q: string): SQL | undefined {
  const tsq = tsQuerySql(q);
  const parts: SQL[] = [];
  if (tsq) parts.push(sql`${PG}."search_vector" @@ to_tsquery('simple', ${tsq})`);
  parts.push(ilike(PG.title, `%${q}%`));
  return or(...parts);
}

function pageRankSql(q: string): SQL {
  const tsq = tsQuerySql(q);
  const title = ilike(PG.title, `%${q}%`);
  const fts = tsq ? sql`${PG}."search_vector" @@ to_tsquery('simple', ${tsq})` : sql`false`;
  const rank = tsq ? sql`ts_rank(${PG}."search_vector", to_tsquery('simple', ${tsq}))` : sql`0`;
  return sql`(CASE WHEN ${title} THEN 2 ELSE 0 END + CASE WHEN ${fts} THEN ${rank} ELSE 0 END)`;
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

/** Walk up to 8 ancestor levels so page hits can show their tree path. */
async function buildPaths(hits: { id: string; title: string; parentId: string | null }[]): Promise<Map<string, string>> {
  const known = new Map<string, { title: string; parentId: string | null }>();
  for (const hit of hits) known.set(hit.id, { title: hit.title, parentId: hit.parentId });
  let frontier = [...new Set(hits.map((hit) => hit.parentId).filter((id): id is string => id !== null && !known.has(id)))];
  for (let depth = 0; depth < 8 && frontier.length > 0; depth += 1) {
    const rows = await db.select({ id: PG.id, title: PG.title, parentId: PG.parentId }).from(PG).where(inArray(PG.id, frontier));
    frontier = [];
    for (const row of rows) {
      if (known.has(row.id)) continue;
      known.set(row.id, { title: row.title, parentId: row.parentId });
      if (row.parentId && !known.has(row.parentId)) frontier.push(row.parentId);
    }
  }
  const paths = new Map<string, string>();
  for (const hit of hits) {
    const parts: string[] = [];
    let cursor: string | null = hit.parentId;
    for (let guard = 0; cursor !== null && guard < 16; guard += 1) {
      const row = known.get(cursor);
      if (!row) break;
      parts.unshift(row.title);
      cursor = row.parentId;
    }
    paths.set(hit.id, parts.join(" / "));
  }
  return paths;
}

/**
 * Workspace-scoped full-text search across issues and wiki pages.
 * Uses the generated `search_vector` columns (GIN indexed) with a title-substring
 * fallback so partial words still match. Pages are filtered by space access.
 */
export async function globalSearch(
  ctx: Ctx,
  workspaceId: string,
  input: SearchInput = {},
): Promise<{ issues: IssueHit[]; pages: PageHit[] }> {
  assertCan(ctx, "issue:view", { workspaceId });
  const q = (input.q ?? "").trim();
  const filters = input.filters ?? {};
  const owner = (() => {
    const role = ctx.memberships.get(workspaceId);
    return role !== undefined && isOwnerRole(role);
  })();

  const issueConditions: (SQL | undefined)[] = [eq(P.workspaceId, workspaceId), isNull(I.deletedAt)];
  if (q) issueConditions.push(issueMatchSql(q));
  if (filters.project) issueConditions.push(eq(P.key, filters.project));
  if (filters.type && (ISSUE_TYPES as readonly string[]).includes(filters.type)) {
    issueConditions.push(eq(I.type, filters.type as (typeof ISSUE_TYPES)[number]));
  }
  if (filters.status && (ISSUE_STATUSES as readonly string[]).includes(filters.status)) {
    issueConditions.push(eq(I.status, filters.status as (typeof ISSUE_STATUSES)[number]));
  }
  if (filters.assignee && UUID.test(filters.assignee)) issueConditions.push(eq(I.assigneeId, filters.assignee));

  const pageConditions: (SQL | undefined)[] = [eq(SP.workspaceId, workspaceId), isNull(SP.archivedAt), isNull(PG.deletedAt)];
  if (!owner) pageConditions.push(sql`coalesce(${SM.access}, ${SP.defaultAccess}) <> 'none'`);
  if (q) pageConditions.push(pageMatchSql(q));
  if (filters.space) pageConditions.push(eq(SP.key, filters.space));

  const issueOrder = q ? [issueRankSql(q), desc(I.updatedAt)] : [desc(I.updatedAt)];
  const pageOrder = q ? [pageRankSql(q), desc(PG.updatedAt)] : [desc(PG.updatedAt)];

  const [issueRows, pageRows] = await Promise.all([
    db
      .select({
        id: I.id,
        number: I.number,
        title: I.title,
        status: I.status,
        type: I.type,
        assigneeId: I.assigneeId,
        updatedAt: I.updatedAt,
        descriptionText: I.descriptionText,
        projectKey: P.key,
        projectName: P.name,
        assigneeName: U.name,
      })
      .from(I)
      .innerJoin(P, eq(I.projectId, P.id))
      .leftJoin(U, eq(U.id, I.assigneeId))
      .where(and(...issueConditions))
      .orderBy(...issueOrder)
      .limit(limitOf(input.issueLimit, 20)),
    db
      .select({
        id: PG.id,
        title: PG.title,
        parentId: PG.parentId,
        updatedAt: PG.updatedAt,
        contentText: PG.contentText,
        spaceKey: SP.key,
        spaceName: SP.name,
        editorName: U.name,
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

  const paths = await buildPaths(pageRows.map((row) => ({ id: row.id, title: row.title, parentId: row.parentId })));

  return {
    issues: issueRows.map((row) => ({
      id: row.id,
      projectKey: row.projectKey,
      number: row.number,
      key: formatIssueKey(row.projectKey, row.number),
      title: row.title,
      status: row.status,
      type: row.type,
      assignee: row.assigneeId && row.assigneeName ? { id: row.assigneeId, name: row.assigneeName } : null,
      projectName: row.projectName,
      snippet: snippetOf(row.descriptionText, q),
      updatedAt: row.updatedAt,
    })),
    pages: pageRows.map((row) => ({
      id: row.id,
      title: row.title,
      spaceKey: row.spaceKey,
      spaceName: row.spaceName,
      path: paths.get(row.id) ?? "",
      snippet: snippetOf(row.contentText, q),
      editor: row.editorName,
      updatedAt: row.updatedAt,
    })),
  };
}
