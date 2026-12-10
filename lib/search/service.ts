import { and, desc, eq, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueFieldValues as IFV, issueLabels as IL } from "@/db/schema/issues";
import { labels as L, projects as P, projectComponents as PC, projectFields as PF, projectReleases as PR } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { pages as PG, pageVersions as PV, spaceMembers as SM, spaces as SP } from "@/db/schema/wiki";
import { issueTypes as IT, memberships as M, statuses as ST } from "@/db/schema/workspaces";
import { assertCan, type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import { buildPagePaths } from "@/lib/wiki/paths";
import { typesByKey } from "@/lib/workspaces/issue-types";
import type { StatusCategory } from "@/lib/workspaces/statuses";
import { coerceFieldValue, type ParsedSearch, parseSearchQuery } from "./query";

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

export type IssueHit = {
  id: string;
  projectKey: string;
  number: number;
  key: string;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  /** Issue type key (stable slug). */
  type: string;
  typeName: string;
  typeColor: string;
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
  issues: { id: string; key: string; title: string; status: string }[];
  pages: { id: string; title: string; spaceKey: string }[];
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
 * Match on the generated `search_vector`, a title or body substring, or the
 * rendered key (`ENG-42`). The substring branches are what make Japanese work:
 * the `simple` configuration cannot segment it into words.
 */
function issueMatchSql(q: string): SQL | undefined {
  const tsq = tsQuerySql(q);
  const parts: SQL[] = [];
  if (tsq) parts.push(sql`${I}."search_vector" @@ to_tsquery('simple', ${tsq})`);
  parts.push(ilike(I.title, `%${q}%`), ilike(I.descriptionText, `%${q}%`), ilike(sql`${P.key} || '-' || ${I.number}::text`, `%${q}%`));
  return or(...parts);
}

/** Key matches rank above title matches, which rank above body-only matches. */
function issueRankSql(q: string): SQL {
  const tsq = tsQuerySql(q);
  const title = ilike(I.title, `%${q}%`);
  const key = ilike(sql`${P.key} || '-' || ${I.number}::text`, `%${q}%`);
  const body = ilike(I.descriptionText, `%${q}%`);
  const fts = tsq ? sql`${I}."search_vector" @@ to_tsquery('simple', ${tsq})` : sql`false`;
  const rank = tsq ? sql`ts_rank(${I}."search_vector", to_tsquery('simple', ${tsq}))` : sql`0`;
  return sql`(CASE WHEN ${key} THEN 4 ELSE 0 END + CASE WHEN ${title} THEN 2 ELSE 0 END + CASE WHEN ${body} THEN 1 ELSE 0 END + CASE WHEN ${fts} THEN ${rank} ELSE 0 END)`;
}

function pageMatchSql(q: string): SQL | undefined {
  const tsq = tsQuerySql(q);
  const parts: SQL[] = [];
  if (tsq) parts.push(sql`${PG}."search_vector" @@ to_tsquery('simple', ${tsq})`);
  parts.push(ilike(PG.title, `%${q}%`), ilike(PG.contentText, `%${q}%`));
  return or(...parts);
}

function pageRankSql(q: string): SQL {
  const tsq = tsQuerySql(q);
  const title = ilike(PG.title, `%${q}%`);
  const body = ilike(PG.contentText, `%${q}%`);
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

const SPRINT_STATES = ["planned", "active", "completed"] as const;

/**
 * Resolves the name-based JQL-lite model to SQL conditions. Every lookup is
 * workspace-scoped; an unresolvable name matches nothing (`false`) rather
 * than silently widening the search.
 */
async function parsedConditions(ctx: Ctx, workspaceId: string, parsed: ParsedSearch): Promise<(SQL | undefined)[]> {
  const conditions: (SQL | undefined)[] = [];

  if (parsed.issueKey) {
    conditions.push(eq(P.key, parsed.issueKey.projectKey), eq(I.number, parsed.issueKey.number));
  }
  if (parsed.status) conditions.push(eq(ST.key, parsed.status));
  if (parsed.category) conditions.push(eq(ST.category, parsed.category));
  if (parsed.type) {
    const byKey = await typesByKey(workspaceId);
    const found = byKey.get(parsed.type);
    conditions.push(found ? eq(I.typeId, found.id) : sql`false`);
  }
  if (parsed.assignee) {
    if (parsed.assignee.toLowerCase() === "me") {
      conditions.push(eq(I.assigneeId, ctx.userId));
    } else {
      const people = await db
        .select({ id: U.id })
        .from(U)
        .innerJoin(M, eq(M.userId, U.id))
        .where(and(eq(M.workspaceId, workspaceId), sql`lower(${U.name}) = lower(${parsed.assignee})`));
      conditions.push(
        people.length > 0
          ? inArray(
              I.assigneeId,
              people.map((p) => p.id),
            )
          : sql`false`,
      );
    }
  }
  for (const label of parsed.labels) {
    conditions.push(
      inArray(
        I.id,
        db
          .select({ id: IL.issueId })
          .from(IL)
          .innerJoin(L, eq(IL.labelId, L.id))
          .innerJoin(P, eq(L.projectId, P.id))
          .where(and(eq(P.workspaceId, workspaceId), sql`lower(${L.name}) = lower(${label})`)),
      ),
    );
  }
  if (parsed.sprint) {
    if ((SPRINT_STATES as readonly string[]).includes(parsed.sprint)) {
      conditions.push(eq(S.state, parsed.sprint as (typeof SPRINT_STATES)[number]));
    } else {
      const sprints = await db
        .select({ id: S.id })
        .from(S)
        .innerJoin(P, eq(P.id, S.projectId))
        .where(and(eq(P.workspaceId, workspaceId), sql`lower(${S.name}) = lower(${parsed.sprint})`));
      conditions.push(
        sprints.length > 0
          ? inArray(
              I.sprintId,
              sprints.map((row) => row.id),
            )
          : sql`false`,
      );
    }
  }
  if (parsed.release) {
    const rows = await db
      .select({ id: PR.id })
      .from(PR)
      .innerJoin(P, eq(P.id, PR.projectId))
      .where(and(eq(P.workspaceId, workspaceId), sql`lower(${PR.name}) = lower(${parsed.release})`));
    conditions.push(
      rows.length > 0
        ? inArray(
            I.releaseId,
            rows.map((row) => row.id),
          )
        : sql`false`,
    );
  }
  if (parsed.component) {
    const rows = await db
      .select({ id: PC.id })
      .from(PC)
      .innerJoin(P, eq(P.id, PC.projectId))
      .where(and(eq(P.workspaceId, workspaceId), sql`lower(${PC.name}) = lower(${parsed.component})`));
    conditions.push(
      rows.length > 0
        ? inArray(
            I.componentId,
            rows.map((row) => row.id),
          )
        : sql`false`,
    );
  }
  if (parsed.parent) {
    const keyMatch = /^([A-Za-z][A-Za-z0-9]*)-(\d+)$/.exec(parsed.parent);
    if (keyMatch?.[1] && keyMatch[2]) {
      const parents = await db
        .select({ id: I.id })
        .from(I)
        .innerJoin(P, eq(P.id, I.projectId))
        .where(
          and(eq(P.workspaceId, workspaceId), eq(P.key, keyMatch[1].toUpperCase()), eq(I.number, Number(keyMatch[2])), isNull(I.deletedAt)),
        );
      conditions.push(parents[0] ? eq(I.parentId, parents[0].id) : sql`false`);
    } else {
      const parents = await db
        .select({ id: I.id })
        .from(I)
        .innerJoin(P, eq(P.id, I.projectId))
        .where(and(eq(P.workspaceId, workspaceId), ilike(I.title, parsed.parent), isNull(I.deletedAt)));
      conditions.push(
        parents.length > 0
          ? inArray(
              I.parentId,
              parents.map((row) => row.id),
            )
          : sql`false`,
      );
    }
  }
  if (parsed.due) {
    const today = now().toISOString().slice(0, 10);
    const plusDays = (days: number) => {
      const date = new Date(`${today}T00:00:00Z`);
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    };
    if (parsed.due === "overdue") conditions.push(sql`${I.dueDate} < ${today}`, sql`${ST.category} <> 'done'`);
    else if (parsed.due === "none") conditions.push(isNull(I.dueDate));
    else if (parsed.due === "today") conditions.push(eq(I.dueDate, today));
    else if (parsed.due === "week") conditions.push(sql`${I.dueDate} >= ${today}`, sql`${I.dueDate} <= ${plusDays(7)}`);
    else conditions.push(eq(I.dueDate, parsed.due));
  }
  for (const field of parsed.fields) {
    const defs = await db
      .select({ id: PF.id, kind: PF.kind })
      .from(PF)
      .innerJoin(P, eq(P.id, PF.projectId))
      .where(and(eq(P.workspaceId, workspaceId), eq(PF.key, field.key)));
    const checks = defs.flatMap((def) => {
      const coerced = coerceFieldValue(def.kind, field.value);
      return coerced.ok
        ? [
            inArray(
              I.id,
              db
                .select({ id: IFV.issueId })
                .from(IFV)
                .where(and(eq(IFV.fieldId, def.id), sql`${IFV.value} = ${JSON.stringify(coerced.value)}::jsonb`)),
            ),
          ]
        : [];
    });
    conditions.push(checks.length > 0 ? or(...checks) : sql`false`);
  }
  return conditions;
}

/**
 * Workspace-scoped full-text search across issues and wiki pages.
 * Uses the generated `search_vector` columns (GIN indexed) with a substring
 * fallback on title and body so partial words and Japanese match (trigram
 * indexed). Pages are filtered by space access.
 */
export async function globalSearch(
  ctx: Ctx,
  workspaceId: string,
  input: SearchInput = {},
): Promise<{ issues: IssueHit[]; pages: PageHit[] }> {
  assertCan(ctx, "issue:view", { workspaceId });
  const q = (input.q ?? "").trim();
  const parsed = parseSearchQuery(q);
  const text = parsed.text;
  const filters = input.filters ?? {};
  const owner = isOwnerIn(ctx, workspaceId);

  const issueConditions: (SQL | undefined)[] = [eq(P.workspaceId, workspaceId), isNull(I.deletedAt)];
  // Restricted projects (Phase 11) stay invisible to unlisted members.
  if (!owner) {
    issueConditions.push(
      sql`(not exists (select 1 from "project_members" r where r.project_id = ${I.projectId}) or exists (select 1 from "project_members" pm where pm.project_id = ${I.projectId} and pm.user_id = ${ctx.userId}))`,
    );
  }
  if (text) issueConditions.push(issueMatchSql(text));
  issueConditions.push(...(await parsedConditions(ctx, workspaceId, parsed)));
  if (filters.project) issueConditions.push(eq(P.key, filters.project));
  if (filters.type) {
    const byKey = await typesByKey(workspaceId);
    const found = byKey.get(filters.type);
    issueConditions.push(found ? eq(I.typeId, found.id) : sql`false`);
  }
  if (filters.status) {
    issueConditions.push(eq(ST.key, filters.status));
  }
  if (filters.assignee && UUID.test(filters.assignee)) issueConditions.push(eq(I.assigneeId, filters.assignee));

  const pageConditions: (SQL | undefined)[] = [eq(SP.workspaceId, workspaceId), isNull(SP.archivedAt), isNull(PG.deletedAt)];
  if (!owner) {
    // Inherited pages follow space access; restricted pages need a grant row.
    pageConditions.push(
      sql`((${PG.inheritSpaceAccess} AND coalesce(${SM.access}, ${SP.defaultAccess}) <> 'none') OR EXISTS (SELECT 1 FROM "page_permissions" pp WHERE pp.page_id = ${PG.id} AND pp.user_id = ${ctx.userId} AND pp.access <> 'none'))`,
    );
  }
  if (q) pageConditions.push(pageMatchSql(q));
  if (filters.space) pageConditions.push(eq(SP.key, filters.space));

  const issueOrder = text ? [issueRankSql(text), desc(I.updatedAt)] : [desc(I.updatedAt)];
  const pageOrder = q ? [pageRankSql(q), desc(PG.updatedAt)] : [desc(PG.updatedAt)];

  const [issueRows, pageRows] = await Promise.all([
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
        descriptionText: I.descriptionText,
        projectKey: P.key,
        projectName: P.name,
        assigneeName: U.name,
      })
      .from(I)
      .innerJoin(P, eq(I.projectId, P.id))
      .innerJoin(ST, eq(ST.id, I.statusId))
      .innerJoin(IT, eq(IT.id, I.typeId))
      .leftJoin(S, eq(S.id, I.sprintId))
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

  const paths = await buildPagePaths(pageRows.map((row) => ({ id: row.id, title: row.title, parentId: row.parentId })));

  return {
    issues: issueRows.map((row) => ({
      id: row.id,
      projectKey: row.projectKey,
      number: row.number,
      key: formatIssueKey(row.projectKey, row.number),
      title: row.title,
      status: row.status,
      statusName: row.statusName,
      category: row.category,
      type: row.type,
      typeName: row.typeName,
      typeColor: row.typeColor,
      assignee: row.assigneeId && row.assigneeName ? { id: row.assigneeId, name: row.assigneeName } : null,
      projectName: row.projectName,
      snippet: snippetOf(row.descriptionText, text),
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
