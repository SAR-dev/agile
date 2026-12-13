import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, lte, ne, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import {
  issueChecklistItems as CI,
  issues as I,
  issueEvents as IE,
  issueFieldValues as IFV,
  issueLinks as IK,
  issueLabels as IL,
  issueWatchers as IW,
} from "@/db/schema/issues";
import { labels as L, projects as P, projectComponents as PC, projectReleases as PR } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { issueTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, roleIn } from "@/lib/permissions/can";
import { readCustomValues } from "@/lib/projects/fields";
import { now } from "@/lib/time";
import { formatIssueKey } from "@/lib/utils";
import { type ParentRule, typesByKey } from "@/lib/workspaces/issue-types";
import { statusesByKey } from "@/lib/workspaces/statuses";
import { ms } from "./cursor-sql";
import { issueByKey, projectByKey } from "./lookup";
import { cursorFromRow, decodeIssueCursor, encodeIssueCursor, type IssueCursorData, type IssueSort, parseIssueSort } from "./pagination";
import type { DetailRow, EventType, IssueDetail, IssueEvent, IssueFilters, IssueSummary, Label, Person, Row, Tx } from "./types";
import { DETAIL, LIST } from "./types";

type Context = {
  people: Map<string, Person>;
  labelMap: Map<string, Label[]>;
  parents: Map<string, { title: string; parentId: string | null }>;
  keys: Map<string, string>;
  sprints: Map<string, string>;
  statuses: Map<string, { key: string; name: string; category: IssueSummary["category"] }>;
  issueTypes: Map<string, { key: string; name: string; color: string; parentRule: ParentRule }>;
  releases: Map<string, string>;
  components: Map<string, string>;
  stats: Map<string, { done: number; total: number; points: number; donePoints: number }>;
  checklists: Map<string, { done: number; total: number }>;
  blocked: Set<string>;
};

async function contextFor(rows: Row[]): Promise<Context> {
  const ids = rows.map((row) => row.id);
  const userIds = [...new Set(rows.flatMap((row) => [row.reporterId, row.assigneeId]).filter((id): id is string => id !== null))];
  const parentIds = [...new Set(rows.map((row) => row.parentId).filter((id): id is string => id !== null))];
  const sprintIds = [...new Set(rows.map((row) => row.sprintId).filter((id): id is string => id !== null))];
  const statusIds = [...new Set(rows.map((row) => row.statusId).filter((id): id is string => id !== null))];
  const typeIds = [...new Set(rows.map((row) => row.typeId).filter((id): id is string => id !== null))];
  const releaseIds = [...new Set(rows.map((row) => row.releaseId).filter((id): id is string => id !== null))];
  const componentIds = [...new Set(rows.map((row) => row.componentId).filter((id): id is string => id !== null))];
  const projectIds = [...new Set(rows.map((row) => row.projectId))];
  const [
    people,
    labelRows,
    parentRows,
    sprintRows,
    statusRows,
    typeRows,
    projectRows,
    childRows,
    blockedRows,
    releaseRows,
    componentRows,
    checklistRows,
  ] = await Promise.all([
    db.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, userIds)),
    db
      .select({ issueId: IL.issueId, id: L.id, name: L.name, color: L.color })
      .from(IL)
      .innerJoin(L, eq(IL.labelId, L.id))
      .where(inArray(IL.issueId, ids))
      .orderBy(L.name),
    db
      .select({ id: I.id, title: I.title, parentId: I.parentId })
      .from(I)
      .innerJoin(IT, eq(IT.id, I.typeId))
      .where(and(inArray(I.projectId, projectIds), or(inArray(I.id, parentIds), eq(IT.parentRule, "none")))),
    db.select({ id: S.id, name: S.name }).from(S).where(inArray(S.id, sprintIds)),
    db.select({ id: ST.id, key: ST.key, name: ST.name, category: ST.category }).from(ST).where(inArray(ST.id, statusIds)),
    db
      .select({ id: IT.id, key: IT.key, name: IT.name, color: IT.color, parentRule: IT.parentRule })
      .from(IT)
      .where(inArray(IT.id, typeIds)),
    db.select({ id: P.id, key: P.key }).from(P).where(inArray(P.id, projectIds)),
    db
      .select({
        parentId: I.parentId,
        done: sql<number>`count(*) filter (where ${ST.category} = 'done')::int`,
        total: sql<number>`count(*)::int`,
        points: sql<number>`coalesce(sum(${I.estimate}), 0)::double precision`,
        donePoints: sql<number>`coalesce(sum(${I.estimate}) filter (where ${ST.category} = 'done'), 0)::double precision`,
      })
      .from(I)
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(and(inArray(I.parentId, ids), isNull(I.deletedAt)))
      .groupBy(I.parentId),
    // A done blocker no longer blocks, so resolved issues clear the badge.
    db
      .select({ target: IK.targetIssueId })
      .from(IK)
      .innerJoin(I, eq(IK.sourceIssueId, I.id))
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(and(eq(IK.type, "blocks"), inArray(IK.targetIssueId, ids), isNull(I.deletedAt), ne(ST.category, "done"))),
    db.select({ id: PR.id, name: PR.name }).from(PR).where(inArray(PR.id, releaseIds)),
    db.select({ id: PC.id, name: PC.name }).from(PC).where(inArray(PC.id, componentIds)),
    db
      .select({
        issueId: CI.issueId,
        done: sql<number>`count(*) filter (where ${CI.done})::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(CI)
      .where(inArray(CI.issueId, ids))
      .groupBy(CI.issueId),
  ]);
  const labelMap = new Map<string, Label[]>();
  for (const row of labelRows) {
    const list = labelMap.get(row.issueId) ?? [];
    list.push({ id: row.id, name: row.name, color: row.color });
    labelMap.set(row.issueId, list);
  }
  return {
    people: new Map(people.map((row) => [row.id, { id: row.id, name: row.name }])),
    labelMap,
    parents: new Map(parentRows.map((row) => [row.id, { title: row.title, parentId: row.parentId }])),
    keys: new Map(projectRows.map((row) => [row.id, row.key])),
    sprints: new Map(sprintRows.map((row) => [row.id, row.name])),
    statuses: new Map(statusRows.map((row) => [row.id, { key: row.key, name: row.name, category: row.category }])),
    issueTypes: new Map(typeRows.map((row) => [row.id, { key: row.key, name: row.name, color: row.color, parentRule: row.parentRule }])),
    releases: new Map(releaseRows.map((row) => [row.id, row.name])),
    components: new Map(componentRows.map((row) => [row.id, row.name])),
    stats: new Map(
      childRows
        .filter((row): row is typeof row & { parentId: string } => row.parentId !== null)
        .map((row) => [row.parentId, { done: row.done, total: row.total, points: Number(row.points), donePoints: Number(row.donePoints) }]),
    ),
    checklists: new Map(checklistRows.map((row) => [row.issueId, { done: row.done, total: row.total }])),
    blocked: new Set(blockedRows.map((row) => row.target)),
  };
}

function toSummary(row: Row, ctx: Context): IssueSummary {
  const projectKey = ctx.keys.get(row.projectId) ?? "";
  let epicTitle: string | null = null;
  let cursor = row.parentId;
  for (let depth = 0; cursor && depth < 10; depth += 1) {
    const parent = ctx.parents.get(cursor);
    if (!parent) break;
    epicTitle = parent.title;
    cursor = parent.parentId;
  }
  const stats = ctx.stats.get(row.id) ?? { done: 0, total: 0, points: 0, donePoints: 0 };
  const status = ctx.statuses.get(row.statusId ?? "") ?? { key: "todo", name: "To do", category: "todo" as const };
  const issueType = ctx.issueTypes.get(row.typeId ?? "") ?? { key: "task", name: "Task", color: "task", parentRule: "epic_child" as const };
  return {
    id: row.id,
    key: formatIssueKey(projectKey, row.number),
    createdAt: row.createdAt.toISOString(),
    projectKey,
    number: row.number,
    title: row.title,
    type: issueType.key,
    typeName: issueType.name,
    typeColor: issueType.color,
    typeParentRule: issueType.parentRule,
    status: status.key,
    statusName: status.name,
    category: status.category,
    priority: row.priority,
    assignee: row.assigneeId ? (ctx.people.get(row.assigneeId) ?? null) : null,
    reporter: ctx.people.get(row.reporterId) ?? { id: row.reporterId, name: "Unknown" },
    points: row.estimate === null ? null : Number(row.estimate),
    labels: ctx.labelMap.get(row.id) ?? [],
    epicTitle,
    sprintId: row.sprintId ?? null,
    sprintName: row.sprintId ? (ctx.sprints.get(row.sprintId) ?? null) : null,
    releaseId: row.releaseId ?? null,
    releaseName: row.releaseId ? (ctx.releases.get(row.releaseId) ?? null) : null,
    componentId: row.componentId ?? null,
    componentName: row.componentId ? (ctx.components.get(row.componentId) ?? null) : null,
    rank: row.rank ?? null,
    updatedAt: row.updatedAt.toISOString(),
    dueDate: row.dueDate ?? null,
    inTriage: row.inTriage,
    triageSnoozedUntil: row.triageSnoozedUntil?.toISOString() ?? null,
    parentId: row.parentId ?? null,
    childDone: stats.done,
    childTotal: stats.total,
    childPoints: stats.points,
    childDonePoints: stats.donePoints,
    checklistDone: ctx.checklists.get(row.id)?.done ?? 0,
    checklistTotal: ctx.checklists.get(row.id)?.total ?? 0,
    blocked: ctx.blocked.has(row.id),
  };
}

async function toSummaries(rows: Row[]): Promise<IssueSummary[]> {
  const ctx = await contextFor(rows);
  return rows.map((row) => toSummary(row, ctx));
}
async function eventsFor(issueId: string): Promise<IssueEvent[]> {
  // Newest-first activity window: very long-lived issues keep growing
  // history, and the detail view only renders the recent tail.
  const rows = await db
    .select({ id: IE.id, actorId: IE.actorId, name: U.name, type: IE.type, payload: IE.payload, createdAt: IE.createdAt })
    .from(IE)
    .innerJoin(U, eq(IE.actorId, U.id))
    .where(eq(IE.issueId, issueId))
    .orderBy(desc(IE.id))
    .limit(200);
  return rows.map((row) => ({
    id: String(row.id),
    actor: { id: row.actorId, name: row.name },
    type: row.type === "field_changed" && row.payload.field === "deleted" ? "deleted" : row.type,
    payload: row.payload,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function writeEvent(tx: Tx, issueId: string, actorId: string, type: EventType, payload: Record<string, unknown>) {
  await tx.insert(IE).values({ issueId, actorId, type, payload });
}

export async function buildDetail(ctx: Ctx, workspaceId: string, issue: DetailRow): Promise<IssueDetail> {
  const [children, links] = await Promise.all([
    db
      .select(DETAIL)
      .from(I)
      .where(and(eq(I.parentId, issue.id), isNull(I.deletedAt)))
      .orderBy(asc(I.rank), asc(I.createdAt), asc(I.id)),
    db
      .select({ type: IK.type, source: IK.sourceIssueId, target: IK.targetIssueId })
      .from(IK)
      .where(or(eq(IK.sourceIssueId, issue.id), eq(IK.targetIssueId, issue.id)))
      .orderBy(IK.id),
  ]);
  const linkedIds = [...new Set(links.map((link) => (link.source === issue.id ? link.target : link.source)))];
  const linkedRows = linkedIds.length
    ? await db
        .select(DETAIL)
        .from(I)
        .innerJoin(P, eq(I.projectId, P.id))
        .where(
          and(
            inArray(I.id, linkedIds),
            eq(P.workspaceId, workspaceId),
            isNull(I.deletedAt),
            // Linked issues in restricted projects stay hidden from unlisted members.
            roleIn(ctx, workspaceId) !== "owner"
              ? sql`(not exists (select 1 from "project_members" r where r.project_id = ${I.projectId}) or exists (select 1 from "project_members" pm where pm.project_id = ${I.projectId} and pm.user_id = ${ctx.userId}))`
              : undefined,
          ),
        )
    : [];
  const [summaries, watchers, watching, parents, checklist] = await Promise.all([
    toSummaries([issue, ...children, ...linkedRows]),
    db.select({ id: U.id, name: U.name, reason: IW.reason }).from(IW).innerJoin(U, eq(IW.userId, U.id)).where(eq(IW.issueId, issue.id)),
    db
      .select({ userId: IW.userId })
      .from(IW)
      .where(and(eq(IW.issueId, issue.id), eq(IW.userId, ctx.userId))),
    issue.parentId
      ? db.select({ key: P.key, number: I.number }).from(I).innerJoin(P, eq(I.projectId, P.id)).where(eq(I.id, issue.parentId)).limit(1)
      : Promise.resolve([]),
    db
      .select({ id: CI.id, label: CI.label, done: CI.done })
      .from(CI)
      .where(eq(CI.issueId, issue.id))
      .orderBy(asc(CI.rank), asc(CI.createdAt), asc(CI.id)),
  ]);
  const summary = summaries[0];
  if (!summary) throw new NotFoundError("Issue not found");
  const childrenSummaries = summaries.slice(1, 1 + children.length);
  const linkedById = new Map(summaries.slice(1 + children.length).map((item) => [item.id, item]));
  return {
    ...summary,
    description: issue.descriptionText ?? "",
    descriptionJson: issue.descriptionJson ?? null,
    customFields: (await readCustomValues([issue.id])).get(issue.id) ?? {},
    resolvedAt: issue.resolvedAt ? issue.resolvedAt.toISOString() : null,
    triagedAt: issue.triagedAt ? issue.triagedAt.toISOString() : null,
    dueDate: issue.dueDate,
    parentKey: parents[0] ? formatIssueKey(parents[0].key, parents[0].number) : null,
    watchers: watchers.map((row) => ({ id: row.id, name: row.name, reason: row.reason })),
    watching: watching.length > 0,
    checklist: checklist.map((row) => ({ id: row.id, label: row.label, done: row.done })),
    events: await eventsFor(issue.id),
    children: childrenSummaries,
    linked: links.flatMap((link) => {
      const linked = linkedById.get(link.source === issue.id ? link.target : link.source);
      if (!linked) return [];
      const type =
        link.source === issue.id
          ? link.type === "relates"
            ? "relates to"
            : link.type
          : link.type === "blocks"
            ? "is blocked by"
            : link.type === "duplicates"
              ? "is duplicated by"
              : "relates to";
      return [{ type, issue: linked }];
    }),
  };
}

export async function getByKey(ctx: Ctx, workspaceId: string, key: string): Promise<IssueDetail> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  return buildDetail(ctx, workspaceId, issue);
}

/**
 * Shared WHERE conditions for issue lists and counts, so a "Showing X of N"
 * footer can never disagree with the list it describes (A2a). The queries
 * must join projects, statuses and sprints for the conditions to resolve.
 */
async function listConditions(
  ctx: Ctx,
  workspaceId: string,
  project: Awaited<ReturnType<typeof projectByKey>> | null,
  filters: IssueFilters,
  deleted = false,
) {
  const conditions = [eq(P.workspaceId, workspaceId), deleted ? isNotNull(I.deletedAt) : isNull(I.deletedAt)];
  if (project) conditions.push(eq(I.projectId, project.id));
  // Workspace-wide lists must not leak restricted projects (Phase 11) to unlisted members.
  if (!project && roleIn(ctx, workspaceId) !== "owner") {
    conditions.push(
      sql`(not exists (select 1 from "project_members" r where r.project_id = ${I.projectId}) or exists (select 1 from "project_members" pm where pm.project_id = ${I.projectId} and pm.user_id = ${ctx.userId}))`,
    );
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
  if (filters.assigneeId) conditions.push(eq(I.assigneeId, filters.assigneeId));
  if (filters.watchingUserId) {
    conditions.push(inArray(I.id, db.select({ id: IW.issueId }).from(IW).where(eq(IW.userId, filters.watchingUserId))));
  }
  if (filters.unassigned) conditions.push(isNull(I.assigneeId));
  if (filters.category) conditions.push(eq(ST.category, filters.category));
  if (filters.openOnly) conditions.push(ne(ST.category, "done"));
  if (filters.sprintState) conditions.push(eq(S.state, filters.sprintState));
  if (filters.parentId) conditions.push(eq(I.parentId, filters.parentId));
  if (filters.priorities && filters.priorities.length > 0) conditions.push(inArray(I.priority, filters.priorities as Row["priority"][]));
  if (filters.labelIds && filters.labelIds.length > 0) {
    conditions.push(inArray(I.id, db.select({ id: IL.issueId }).from(IL).where(inArray(IL.labelId, filters.labelIds))));
  }
  if (filters.blockedOnly) {
    conditions.push(
      sql`exists (select 1 from "issue_links" il join "issues" src on src.id = il.source_issue_id join "statuses" sst on sst.id = src.status_id where il.type = 'blocks' and il.target_issue_id = "issues"."id" and sst.category <> 'done' and src.deleted_at is null)`,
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
  for (const check of filters.customEquals ?? []) {
    conditions.push(
      inArray(
        I.id,
        db
          .select({ id: IFV.issueId })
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
    const term = `%${filters.search}%`;
    const textMatch = or(
      ilike(I.title, term),
      ilike(I.descriptionText, term),
      ilike(sql`${P.key} || '-' || ${I.number}::text`, term),
      inArray(I.id, db.select({ id: IL.issueId }).from(IL).innerJoin(L, eq(IL.labelId, L.id)).where(ilike(L.name, term))),
    );
    if (textMatch) conditions.push(textMatch);
  }
  if (filters.before) conditions.push(sql`${I.rank} < ${filters.before}`);
  return conditions;
}

export async function listIssues(ctx: Ctx, workspaceId: string, projectKey?: string, filters: IssueFilters = {}): Promise<IssueSummary[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "issue:view") : null;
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
function sortOrder(sort: IssueSort): SQL[] {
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
function cursorCondition(sort: IssueSort, cursor: IssueCursorData): SQL {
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

export type IssuePage = { items: IssueSummary[]; nextCursor: string | null };

/**
 * One cursor page of issues in a server-side sort (A2b). `limit` is clamped
 * to 1–100; fetch one extra row to decide `nextCursor` without a count query.
 */
export async function listIssuesPage(ctx: Ctx, workspaceId: string, projectKey?: string, filters: IssueFilters = {}): Promise<IssuePage> {
  assertCan(ctx, "issue:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "issue:view") : null;
  const conditions = await listConditions(ctx, workspaceId, project, filters);
  const sort = parseIssueSort(filters.sort);
  if (filters.cursor) {
    const cursor = decodeIssueCursor(filters.cursor, sort);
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
  const nextCursor = rows.length > limit && last ? encodeIssueCursor(cursorFromRow(sort, last)) : null;
  return { items: await toSummaries(pageRows), nextCursor };
}

/** Total issues matching the same filters as `listIssues` (the `limit` window is ignored). Used for honest "Showing X of N" footers. */
export async function countIssues(ctx: Ctx, workspaceId: string, projectKey?: string, filters: IssueFilters = {}): Promise<number> {
  assertCan(ctx, "issue:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "issue:view") : null;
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

/** Soft-deleted (archived) issues for the trash view; same scope/filters shape as listIssues. */
export async function listDeletedIssues(
  ctx: Ctx,
  workspaceId: string,
  projectKey?: string,
  filters: IssueFilters = {},
): Promise<IssueSummary[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const project = projectKey ? await projectByKey(ctx, workspaceId, projectKey, "issue:view") : null;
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

export async function listEvents(ctx: Ctx, workspaceId: string, key: string): Promise<IssueEvent[]> {
  const { issue } = await issueByKey(ctx, workspaceId, key, "issue:view");
  return eventsFor(issue.id);
}
