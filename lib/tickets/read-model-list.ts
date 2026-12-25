import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, lte, ne, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { tickets as I, ticketFieldValues as IFV, ticketLabels as IL, ticketWatchers as IW } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { likePattern } from "@/lib/like";
import { assertCan, type Ctx, roleIn } from "@/lib/permissions/can";
import { projectVisibleSql } from "@/lib/permissions/project-sql";
import { parsedConditions } from "@/lib/search/conditions";
import { now } from "@/lib/time";
import { statusesByKey } from "@/lib/workspaces/statuses";
import { typesByKey } from "@/lib/workspaces/ticket-types";
import { ms } from "./cursor-sql";
import { ticketKeyMatchSql } from "./key-match";
import { projectByKey } from "./lookup";
import {
  cursorFromRow,
  decodeTicketCursor,
  encodeTicketCursor,
  parseTicketSort,
  type TicketCursorData,
  type TicketSort,
} from "./pagination";
import { toSummaries } from "./read-model-context";
import type { Row, TicketFilters, TicketSummary } from "./types";
import { LIST } from "./types";

/** Ticket list reads: shared conditions, bounded lists, cursor pagination. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Shared WHERE conditions for ticket lists and counts, so a "Showing X of N"
 * footer can never disagree with the list it describes (A2a). The queries
 * must join projects, statuses and sprints for the conditions to resolve.
 */
async function listConditions(
  ctx: Ctx,
  workspaceId: string,
  project: Awaited<ReturnType<typeof projectByKey>> | null,
  filters: TicketFilters,
  deleted = false,
) {
  const conditions = [eq(P.workspaceId, workspaceId), deleted ? isNotNull(I.deletedAt) : isNull(I.deletedAt)];
  if (project) conditions.push(eq(I.projectId, project.id));
  // Workspace-wide lists must not leak restricted projects (Phase 11) to unlisted members.
  if (!project && roleIn(ctx, workspaceId) !== "owner") {
    conditions.push(projectVisibleSql(I.projectId, ctx.userId));
  }
  if (filters.status) {
    const byKey = await statusesByKey(workspaceId);
    const found = byKey.get(filters.status);
    conditions.push(found ? eq(I.statusId, found.id) : sql`false`);
  }
  if (filters.type) {
    const byKey = await typesByKey(workspaceId);
    const found = byKey.get(filters.type);
    conditions.push(found ? eq(I.typeId, found.id) : sql`false`);
  }
  if (filters.types && filters.types.length > 0) {
    const byKey = await typesByKey(workspaceId);
    const typeIds = filters.types.flatMap((key) => byKey.get(key)?.id ?? []);
    conditions.push(typeIds.length > 0 ? inArray(I.typeId, typeIds) : sql`false`);
  }
  if (filters.assigneeId) conditions.push(eq(I.assigneeId, filters.assigneeId));
  if (filters.assigneeIds && filters.assigneeIds.length > 0) conditions.push(inArray(I.assigneeId, filters.assigneeIds));
  if (filters.watchingUserId) {
    conditions.push(inArray(I.id, db.select({ id: IW.ticketId }).from(IW).where(eq(IW.userId, filters.watchingUserId))));
  }
  if (filters.unassigned) conditions.push(isNull(I.assigneeId));
  if (filters.category) conditions.push(eq(ST.category, filters.category));
  if (filters.openOnly) conditions.push(ne(ST.category, "done"));
  if (filters.sprintState) conditions.push(eq(S.state, filters.sprintState));
  if (filters.parentId) conditions.push(eq(I.parentId, filters.parentId));
  if (filters.ancestorId) {
    // UNION (not UNION ALL) so a loop in stored parent ids still terminates.
    conditions.push(sql`${I.id} in (
      with recursive below(id) as (
        select child.id from "tickets" child where child.parent_id = ${filters.ancestorId}
        union
        select child.id from "tickets" child join below on child.parent_id = below.id
      )
      select id from below
    )`);
  }
  if (filters.priorities && filters.priorities.length > 0) conditions.push(inArray(I.priority, filters.priorities as Row["priority"][]));
  if (filters.labelIds && filters.labelIds.length > 0) {
    conditions.push(inArray(I.id, db.select({ id: IL.ticketId }).from(IL).where(inArray(IL.labelId, filters.labelIds))));
  }
  if (filters.blockedOnly) {
    conditions.push(
      sql`exists (select 1 from "ticket_links" il join "tickets" src on src.id = il.source_ticket_id join "statuses" sst on sst.id = src.status_id where il.type = 'blocks' and il.target_ticket_id = "tickets"."id" and sst.category <> 'done' and src.deleted_at is null)`,
    );
  }
  // Triage items wait in their own queue: every other list excludes them unless asked.
  conditions.push(eq(I.inTriage, filters.inTriage ?? false));
  if (filters.triageSnoozed === "visible") {
    conditions.push(or(isNull(I.triageSnoozedUntil), lte(I.triageSnoozedUntil, now())) as SQL);
  } else if (filters.triageSnoozed === "snoozed") {
    conditions.push(sql`${I.triageSnoozedUntil} > ${now().toISOString()}::timestamptz`);
  }
  if (filters.noDueDate) conditions.push(isNull(I.dueDate));
  if (filters.dueFrom) conditions.push(sql`${I.dueDate} >= ${filters.dueFrom}`);
  if (filters.dueTo) conditions.push(sql`${I.dueDate} <= ${filters.dueTo}`);
  if (filters.dueBefore) conditions.push(sql`${I.dueDate} < ${filters.dueBefore}`);
  if (filters.overlappingDates) {
    // A span [start ?? due, due ?? start] overlaps the window when it starts on or
    // before the window's end and ends on or after its start; undated tickets drop out.
    const { from, to } = filters.overlappingDates;
    conditions.push(sql`coalesce(${I.startDate}, ${I.dueDate}) <= ${to}::date and coalesce(${I.dueDate}, ${I.startDate}) >= ${from}::date`);
  }
  if (filters.undated) conditions.push(sql`${I.startDate} is null and ${I.dueDate} is null`);
  if (filters.dated) conditions.push(sql`(${I.startDate} is not null or ${I.dueDate} is not null)`);
  for (const check of filters.customEquals ?? []) {
    conditions.push(
      inArray(
        I.id,
        db
          .select({ id: IFV.ticketId })
          .from(IFV)
          .where(and(eq(IFV.fieldId, check.fieldId), sql`${IFV.value} = ${JSON.stringify(check.value)}::jsonb`)),
      ),
    );
  }
  if (filters.releaseId === null) conditions.push(isNull(I.releaseId));
  else if (filters.releaseId) conditions.push(eq(I.releaseId, filters.releaseId));
  if (filters.componentId === null) conditions.push(isNull(I.componentId));
  else if (filters.componentId) conditions.push(eq(I.componentId, filters.componentId));
  if (filters.sprintId === null) conditions.push(isNull(I.sprintId));
  else if (filters.sprintId) conditions.push(eq(I.sprintId, filters.sprintId));
  if (filters.search) {
    const term = likePattern(filters.search);
    // Every branch must be indexable on tickets, or the OR scans the whole table.
    const textMatch = or(
      ilike(I.title, term),
      ilike(I.descriptionText, term),
      ticketKeyMatchSql(filters.search),
      sql`${I.id} = any(array(select il.ticket_id from "ticket_labels" il join "labels" l on l.id = il.label_id where l.name ilike ${term}))`,
    );
    if (textMatch) conditions.push(textMatch);
  }
  if (filters.before) {
    conditions.push(
      filters.beforeId && UUID.test(filters.beforeId)
        ? sql`(${I.rank}, ${I.id}) < (${filters.before}::text, ${filters.beforeId}::uuid)`
        : sql`${I.rank} < ${filters.before}`,
    );
  }
  const jql = filters.jql ? await parsedConditions(ctx, workspaceId, filters.jql) : [];
  return [...conditions, ...jql];
}

export async function listTickets(
  ctx: Ctx,
  workspaceId: string,
  projectKey?: string,
  filters: TicketFilters = {},
): Promise<TicketSummary[]> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "ticket:view") : null;
  const conditions = await listConditions(ctx, workspaceId, project, filters);
  const rows = await db
    .select(LIST)
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .leftJoin(S, eq(S.id, I.sprintId))
    .where(and(...conditions))
    .orderBy(desc(I.rank), desc(I.id))
    .limit(Math.min(Math.max(filters.limit ?? 50, 1), 200));
  return toSummaries(rows);
}

const PRIORITY_INDEX_SQL = sql`case ${I.priority} when 'highest' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 when 'lowest' then 4 else 2 end`;

/** ORDER BY fragments for each server sort (A2b); id is always the final tiebreak. */
function sortOrder(sort: TicketSort): SQL[] {
  switch (sort) {
    case "created":
      return [sql`${ms(I.createdAt)} desc`, desc(I.id)];
    case "created-asc":
      return [sql`${ms(I.createdAt)} asc`, asc(I.id)];
    case "due":
      return [sql`${I.dueDate} asc nulls last`, sql`${ms(I.updatedAt)} desc`, desc(I.id)];
    case "priority":
      return [sql`${PRIORITY_INDEX_SQL} asc`, sql`${ms(I.updatedAt)} desc`, desc(I.id)];
    case "rank":
      return [desc(I.rank), desc(I.id)];
    case "updated":
      return [sql`${ms(I.updatedAt)} desc`, desc(I.id)];
  }
}

/** Keyset predicate: rows strictly after the cursor in the sort order. */
function cursorCondition(sort: TicketSort, cursor: TicketCursorData): SQL {
  switch (sort) {
    case "created":
      return sql`(${ms(I.createdAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`;
    case "created-asc":
      return sql`(${ms(I.createdAt)}, ${I.id}) > (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`;
    case "updated":
      return sql`(${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)`;
    case "due":
      return cursor.due === null
        ? sql`(${I.dueDate} is null and (${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid))`
        : sql`(${I.dueDate} > ${cursor.due} or (${I.dueDate} = ${cursor.due} and (${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)) or ${I.dueDate} is null)`;
    case "priority":
      return sql`(${PRIORITY_INDEX_SQL} > ${cursor.prio ?? 2} or (${PRIORITY_INDEX_SQL} = ${cursor.prio ?? 2} and (${ms(I.updatedAt)}, ${I.id}) < (${cursor.ts}::timestamptz, ${cursor.id}::uuid)))`;
    case "rank":
      return cursor.rank === null
        ? sql`(${I.rank} is not null or (${I.rank} is null and ${I.id} < ${cursor.id}))`
        : sql`(${I.rank}, ${I.id}) < (${cursor.rank}::text, ${cursor.id}::uuid)`;
  }
}

export type TicketPage = { items: TicketSummary[]; nextCursor: string | null };

/**
 * One cursor page of tickets in a server-side sort (A2b). `limit` is clamped
 * to 1–100; fetch one extra row to decide `nextCursor` without a count query.
 */
export async function listTicketsPage(
  ctx: Ctx,
  workspaceId: string,
  projectKey?: string,
  filters: TicketFilters = {},
): Promise<TicketPage> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "ticket:view") : null;
  const conditions = await listConditions(ctx, workspaceId, project, filters);
  const sort = parseTicketSort(filters.sort);
  if (filters.cursor) {
    const cursor = decodeTicketCursor(filters.cursor, sort);
    if (!cursor) throw new ValidationError("Invalid pagination cursor", { cursor: "invalid" });
    conditions.push(cursorCondition(sort, cursor));
  }
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
  const rows = await db
    .select(LIST)
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .leftJoin(S, eq(S.id, I.sprintId))
    .where(and(...conditions))
    .orderBy(...sortOrder(sort))
    .limit(limit + 1);
  const pageRows = rows.slice(0, limit);
  const last = pageRows.at(-1);
  const nextCursor = rows.length > limit && last ? encodeTicketCursor(cursorFromRow(sort, last)) : null;
  return { items: await toSummaries(pageRows), nextCursor };
}

/** Total tickets matching the same filters as `listTickets` (the `limit` window is ignored). Used for honest "Showing X of N" footers. */
export async function countTickets(ctx: Ctx, workspaceId: string, projectKey?: string, filters: TicketFilters = {}): Promise<number> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "ticket:view") : null;
  const conditions = await listConditions(ctx, workspaceId, project, filters);
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .leftJoin(S, eq(S.id, I.sprintId))
    .where(and(...conditions));
  return row?.value ?? 0;
}

/** Soft-deleted (archived) tickets for the trash view; same scope/filters shape as listTickets. */
export async function listDeletedTickets(
  ctx: Ctx,
  workspaceId: string,
  projectKey?: string,
  filters: TicketFilters = {},
): Promise<TicketSummary[]> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "ticket:view") : null;
  const conditions = await listConditions(ctx, workspaceId, project, filters, true);
  const rows = await db
    .select(LIST)
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .leftJoin(S, eq(S.id, I.sprintId))
    .where(and(...conditions))
    .orderBy(desc(I.rank), desc(I.id))
    .limit(Math.min(Math.max(filters.limit ?? 200, 1), 200));
  return toSummaries(rows);
}
