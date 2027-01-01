import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprintTicketHistory as H, sprints as S } from "@/db/schema/sprints";
import { tickets as I } from "@/db/schema/tickets";
import { statuses as ST } from "@/db/schema/workspaces";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { sprintScoped } from "./scoped";

export type SprintScopeEntry = {
  ticketId: string;
  projectKey: string;
  number: number;
  title: string;
  statusName: string;
  blocked: boolean;
  /** Current estimate (numeric column as string), or null when unset. */
  estimate: string | null;
  category: string;
  updatedAt: Date;
  /** Latest history stint for this sprint; undefined when the ticket predates history. */
  snapshot: string | null | undefined;
  estimateAtEnd: string | null;
  addedAt: Date | null;
  removedAt: Date | null;
  outcome: string | null;
};

export type SprintScope = {
  sprint: Awaited<ReturnType<typeof sprintScoped>>["sprint"];
  entries: SprintScopeEntry[];
  hasHistory: boolean;
};

/** Left the sprint mid-flight: removedAt stamped, outcome still null. */
export function isRemovedMidSprint(entry: SprintScopeEntry): boolean {
  return entry.removedAt !== null && entry.outcome === null;
}

/** Completed outcome, or currently done while still in the sprint. Shared by report, burndown and progress bars. */
export function isSprintEntryCompleted(entry: SprintScopeEntry): boolean {
  if (entry.outcome === "completed") return true;
  return !isRemovedMidSprint(entry) && entry.outcome === null && entry.category === "done";
}

/** Snapshot weight: the estimate captured when the ticket joined, else its current estimate. */
export function scopeWeight(entry: SprintScopeEntry): number {
  if (entry.snapshot !== undefined && entry.snapshot !== null) return Number(entry.snapshot);
  return Number(entry.estimate ?? 0);
}

/** Completed tickets use their end-of-sprint snapshot when history recorded one. */
export function completedEntryWeight(entry: SprintScopeEntry): number {
  if (entry.outcome === "completed" && entry.estimateAtEnd !== null) return Number(entry.estimateAtEnd);
  return scopeWeight(entry);
}

export type SprintPointTotals = { committed: number; completed: number };

/**
 * History-based committed/completed point totals for many sprints in one batch.
 * Uses the same scope definition as loadSprintScope / sprintReportData, so the
 * board, overview, home, sprint list and report cannot drift apart when
 * estimates change or tickets leave a sprint mid-flight.
 */
export async function sprintPointTotals(workspaceId: string, sprintIds: string[]): Promise<Map<string, SprintPointTotals>> {
  const totals = new Map<string, SprintPointTotals>();
  const unique = [...new Set(sprintIds)];
  if (unique.length === 0) return totals;
  const owned = await db
    .select({ id: S.id })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .where(and(inArray(S.id, unique), eq(P.workspaceId, workspaceId)));
  const ownedIds = owned.map((row) => row.id);
  for (const id of unique) totals.set(id, { committed: 0, completed: 0 });
  if (ownedIds.length === 0) return totals;

  const historyRows = await db
    .select({
      sprintId: H.sprintId,
      ticketId: H.ticketId,
      estimateAtAdd: H.estimateAtAdd,
      estimateAtEnd: H.estimateAtEnd,
      addedAt: H.addedAt,
      removedAt: H.removedAt,
      outcome: H.outcome,
    })
    .from(H)
    .innerJoin(S, eq(S.id, H.sprintId))
    .innerJoin(P, eq(P.id, S.projectId))
    .where(and(inArray(H.sprintId, ownedIds), eq(P.workspaceId, workspaceId)))
    .orderBy(H.addedAt);
  const latestBySprint = new Map<string, Map<string, (typeof historyRows)[number]>>();
  const historyTicketIds = new Set<string>();
  for (const row of historyRows) {
    let byTicket = latestBySprint.get(row.sprintId);
    if (!byTicket) {
      byTicket = new Map();
      latestBySprint.set(row.sprintId, byTicket);
    }
    byTicket.set(row.ticketId, row);
    historyTicketIds.add(row.ticketId);
  }

  const ticketSelect = {
    id: I.id,
    sprintId: I.sprintId,
    estimate: I.estimate,
    category: ST.category,
    updatedAt: I.updatedAt,
  };
  const current = await db
    .select(ticketSelect)
    .from(I)
    .innerJoin(P, eq(P.id, I.projectId))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(and(eq(P.workspaceId, workspaceId), isNull(I.deletedAt), inArray(I.sprintId, ownedIds)));
  const byId = new Map(current.map((row) => [row.id, row]));
  const missing = [...historyTicketIds].filter((id) => !byId.has(id));
  if (missing.length > 0) {
    const rows = await db
      .select(ticketSelect)
      .from(I)
      .innerJoin(P, eq(P.id, I.projectId))
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(and(eq(P.workspaceId, workspaceId), inArray(I.id, missing)));
    for (const row of rows) byId.set(row.id, row);
  }

  for (const sprintId of ownedIds) {
    const byTicket = latestBySprint.get(sprintId) ?? new Map();
    const ticketIds = new Set<string>([...byTicket.keys(), ...current.filter((row) => row.sprintId === sprintId).map((row) => row.id)]);
    let committed = 0;
    let completed = 0;
    for (const ticketId of ticketIds) {
      const row = byId.get(ticketId);
      if (!row) continue;
      const history = byTicket.get(ticketId);
      const entry: SprintScopeEntry = {
        ticketId,
        projectKey: "",
        number: 0,
        title: "",
        statusName: "",
        blocked: false,
        estimate: row.estimate,
        category: row.category,
        updatedAt: row.updatedAt,
        snapshot: history ? history.estimateAtAdd : undefined,
        estimateAtEnd: history?.estimateAtEnd ?? null,
        addedAt: history?.addedAt ?? null,
        removedAt: history?.removedAt ?? null,
        outcome: history?.outcome ?? null,
      };
      committed += scopeWeight(entry);
      if (isSprintEntryCompleted(entry)) completed += completedEntryWeight(entry);
    }
    totals.set(sprintId, { committed, completed });
  }
  return totals;
}

/**
 * Everything that ever belonged to this sprint, merged with each ticket's latest
 * history stint — the one scope definition the burndown and the sprint report
 * share, so their numbers can never disagree (A1/A8).
 */
export async function loadSprintScope(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<SprintScope> {
  assertCan(ctx, "ticket:view", { workspaceId });
  const { sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);

  const historyRows = await db
    .select({
      ticketId: H.ticketId,
      estimateAtAdd: H.estimateAtAdd,
      estimateAtEnd: H.estimateAtEnd,
      addedAt: H.addedAt,
      removedAt: H.removedAt,
      outcome: H.outcome,
    })
    .from(H)
    .where(eq(H.sprintId, sprint.id))
    .orderBy(H.addedAt);
  const latestByTicket = new Map<string, (typeof historyRows)[number]>();
  for (const row of historyRows) latestByTicket.set(row.ticketId, row);

  const ticketSelect = {
    id: I.id,
    projectKey: P.key,
    number: I.number,
    title: I.title,
    statusName: ST.name,
    blocked: sql<boolean>`exists (select 1 from "ticket_links" il join "tickets" src on src.id = il.source_ticket_id join "statuses" sst on sst.id = src.status_id where il.type = 'blocks' and il.target_ticket_id = ${I.id} and sst.category <> 'done' and src.deleted_at is null)`,
    estimate: I.estimate,
    category: ST.category,
    updatedAt: I.updatedAt,
  };
  const current = await db
    .select(ticketSelect)
    .from(I)
    .innerJoin(P, eq(I.projectId, P.id))
    .innerJoin(ST, eq(ST.id, I.statusId))
    .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
  const byId = new Map(current.map((row) => [row.id, row]));
  const missing = [...latestByTicket.keys()].filter((id) => !byId.has(id));
  if (missing.length > 0) {
    const rows = await db
      .select(ticketSelect)
      .from(I)
      .innerJoin(P, eq(I.projectId, P.id))
      .innerJoin(ST, eq(ST.id, I.statusId))
      .where(inArray(I.id, missing));
    for (const row of rows) byId.set(row.id, row);
  }

  const entries: SprintScopeEntry[] = [...byId.values()].map((row) => {
    const history = latestByTicket.get(row.id);
    return {
      ticketId: row.id,
      projectKey: row.projectKey,
      number: row.number,
      title: row.title,
      statusName: row.statusName,
      blocked: row.blocked,
      estimate: row.estimate,
      category: row.category,
      updatedAt: row.updatedAt,
      snapshot: history ? history.estimateAtAdd : undefined,
      estimateAtEnd: history?.estimateAtEnd ?? null,
      addedAt: history?.addedAt ?? null,
      removedAt: history?.removedAt ?? null,
      outcome: history?.outcome ?? null,
    };
  });

  return { sprint, entries, hasHistory: historyRows.length > 0 };
}
