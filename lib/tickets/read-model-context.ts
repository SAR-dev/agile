import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { labels as L, projects as P, projectComponents as PC, projectReleases as PR } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { ticketChecklistItems as CI, tickets as I, ticketLinks as IK, ticketLabels as IL } from "@/db/schema/tickets";
import { ticketTypes as IT, statuses as ST } from "@/db/schema/workspaces";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { formatTicketKey } from "@/lib/utils";
import type { ParentRule } from "@/lib/workspaces/ticket-types";
import type { Label, Person, Row, TicketSummary } from "./types";

/**
 * Batch-loaded lookup context for the ticket read paths: one round of
 * parallel inArray queries per read instead of per-row queries.
 * Extracted from read-model.ts; the public surface stays re-exported
 * from there (list reads in read-model-list.ts, detail in
 * read-model-detail.ts).
 */

export type Context = {
  people: Map<string, Person>;
  labelMap: Map<string, Label[]>;
  parents: Map<string, { title: string; parentId: string | null }>;
  keys: Map<string, string>;
  sprints: Map<string, string>;
  statuses: Map<string, { key: string; name: string; category: TicketSummary["category"] }>;
  ticketTypes: Map<string, { key: string; name: string; color: string; parentRule: ParentRule }>;
  releases: Map<string, string>;
  components: Map<string, string>;
  stats: Map<string, { done: number; total: number; points: number; donePoints: number }>;
  checklists: Map<string, { done: number; total: number }>;
  blocked: Set<string>;
};

export async function contextFor(rows: Row[]): Promise<Context> {
  if (rows.length === 0) {
    // Empty page: skip all twelve companion queries.
    return {
      people: new Map(),
      labelMap: new Map(),
      parents: new Map(),
      keys: new Map(),
      sprints: new Map(),
      statuses: new Map(),
      ticketTypes: new Map(),
      releases: new Map(),
      components: new Map(),
      stats: new Map(),
      checklists: new Map(),
      blocked: new Set(),
    };
  }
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
    db.select({ id: U.id, name: U.name, avatarKey: U.avatarKey }).from(U).where(inArray(U.id, userIds)),
    db
      .select({ ticketId: IL.ticketId, id: L.id, name: L.name, color: L.color })
      .from(IL)
      .innerJoin(L, eq(IL.labelId, L.id))
      .where(inArray(IL.ticketId, ids))
      .orderBy(L.name),
    // Ancestor closure only (was: every root-type ticket in the projects,
    // i.e. all epics on every list page). One recursive CTE walks parents.
    (async () => {
      if (parentIds.length === 0) return [] as { id: string; title: string; parentId: string | null }[];
      const result = await db.execute(sql`
        with recursive anc(id, title, parent_id, depth) as (
          select ${I.id}, ${I.title}, ${I.parentId}, 0 from ${I}
          where ${I.id} in (${sql.join(
            parentIds.map((id) => sql`${id}`),
            sql`, `,
          )})
          union all
          select parent.id, parent.title, parent.parent_id, anc.depth + 1
          from anc
          join ${I} parent on parent.id = anc.parent_id
          where anc.depth < 20
        )
        select id, title, parent_id from anc
      `);
      return (result as unknown as { rows: { id: string; title: string; parent_id: string | null }[] }).rows.map((row) => ({
        id: row.id,
        title: row.title,
        parentId: row.parent_id,
      }));
    })(),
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
    // A done blocker no longer blocks, so resolved tickets clear the badge.
    db
      .select({ target: IK.targetTicketId })
      .from(IK)
      .innerJoin(I, eq(IK.sourceTicketId, I.id))
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(and(eq(IK.type, "blocks"), inArray(IK.targetTicketId, ids), isNull(I.deletedAt), ne(ST.category, "done"))),
    db.select({ id: PR.id, name: PR.name }).from(PR).where(inArray(PR.id, releaseIds)),
    db.select({ id: PC.id, name: PC.name }).from(PC).where(inArray(PC.id, componentIds)),
    db
      .select({
        ticketId: CI.ticketId,
        done: sql<number>`count(*) filter (where ${CI.done})::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(CI)
      .where(inArray(CI.ticketId, ids))
      .groupBy(CI.ticketId),
  ]);
  const labelMap = new Map<string, Label[]>();
  for (const row of labelRows) {
    const list = labelMap.get(row.ticketId) ?? [];
    list.push({ id: row.id, name: row.name, color: row.color });
    labelMap.set(row.ticketId, list);
  }
  return {
    people: new Map(people.map((row) => [row.id, { id: row.id, name: row.name, avatarUrl: avatarUrlFor(row) }])),
    labelMap,
    parents: new Map(parentRows.map((row) => [row.id, { title: row.title, parentId: row.parentId }])),
    keys: new Map(projectRows.map((row) => [row.id, row.key])),
    sprints: new Map(sprintRows.map((row) => [row.id, row.name])),
    statuses: new Map(statusRows.map((row) => [row.id, { key: row.key, name: row.name, category: row.category }])),
    ticketTypes: new Map(typeRows.map((row) => [row.id, { key: row.key, name: row.name, color: row.color, parentRule: row.parentRule }])),
    releases: new Map(releaseRows.map((row) => [row.id, row.name])),
    components: new Map(componentRows.map((row) => [row.id, row.name])),
    stats: new Map(
      childRows
        .filter((row): row is typeof row & { parentId: string } => row.parentId !== null)
        .map((row) => [row.parentId, { done: row.done, total: row.total, points: Number(row.points), donePoints: Number(row.donePoints) }]),
    ),
    checklists: new Map(checklistRows.map((row) => [row.ticketId, { done: row.done, total: row.total }])),
    blocked: new Set(blockedRows.map((row) => row.target)),
  };
}

function toSummary(row: Row, ctx: Context): TicketSummary {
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
  const ticketType = ctx.ticketTypes.get(row.typeId ?? "") ?? {
    key: "task",
    name: "Task",
    color: "task",
    parentRule: "epic_child" as const,
  };
  return {
    id: row.id,
    key: formatTicketKey(projectKey, row.number),
    createdAt: row.createdAt.toISOString(),
    projectKey,
    number: row.number,
    title: row.title,
    type: ticketType.key,
    typeName: ticketType.name,
    typeColor: ticketType.color,
    typeParentRule: ticketType.parentRule,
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
    startDate: row.startDate ?? null,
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

export async function toSummaries(rows: Row[]): Promise<TicketSummary[]> {
  const ctx = await contextFor(rows);
  return rows.map((row) => toSummary(row, ctx));
}
