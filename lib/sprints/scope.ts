import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";
import { sprintTicketHistory as H } from "@/db/schema/sprints";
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

/** Snapshot weight: the estimate captured when the ticket joined, else its current estimate. */
export function scopeWeight(entry: SprintScopeEntry): number {
  if (entry.snapshot !== undefined && entry.snapshot !== null) return Number(entry.snapshot);
  return Number(entry.estimate ?? 0);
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
