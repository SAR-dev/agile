import { and, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { worklogs as W } from "@/db/schema/tickets";
import type { AnalyticsInputs } from "./analytics-context";
import type { EstimateRow, EstimateVariance } from "./analytics-types";

/**
 * Estimate vs logged time, reported side by side because points and hours are
 * different units: per ticket, per type (averages only over rows that have the
 * value) and the rows missing one side.
 */
export async function estimateVarianceReport({ tickets, typeById, refOf }: AnalyticsInputs): Promise<EstimateVariance> {
  const ids = tickets.map((row) => row.id);
  const loggedByTicket = new Map<string, number>();
  if (ids.length > 0) {
    const logRows = await db
      .select({ ticketId: W.ticketId, minutes: sql<number>`coalesce(sum(${W.minutes}), 0)` })
      .from(W)
      .where(and(inArray(W.ticketId, ids), isNull(W.deletedAt)))
      .groupBy(W.ticketId);
    for (const row of logRows) loggedByTicket.set(row.ticketId, Number(row.minutes));
  }
  const estimateRows: EstimateRow[] = tickets.map((row) => ({
    ...refOf(row),
    typeName: typeById.get(row.typeId)?.name ?? "Task",
    estimate: row.estimate ? Number(row.estimate) : null,
    loggedHours: Math.round(((loggedByTicket.get(row.id) ?? 0) / 60) * 100) / 100,
  }));
  const estimateByTicketId = new Map(tickets.map((row, index) => [row.id, estimateRows[index]]));
  type ByTypeEntry = { typeKey: string; typeName: string; tickets: number; withBoth: number; estimates: number[]; logged: number[] };
  const byType = new Map<string, ByTypeEntry>();
  for (const row of tickets) {
    const type = typeById.get(row.typeId);
    const key = type?.key ?? "task";
    const entry = byType.get(key) ?? {
      typeKey: key,
      typeName: type?.name ?? "Task",
      tickets: 0,
      withBoth: 0,
      estimates: [] as number[],
      logged: [] as number[],
    };
    const mine = estimateByTicketId.get(row.id);
    entry.tickets += 1;
    if (mine?.estimate !== null && mine !== undefined) entry.estimates.push(mine.estimate);
    if (mine && mine.loggedHours > 0) entry.logged.push(mine.loggedHours);
    if (mine?.estimate !== null && mine !== undefined && mine.loggedHours > 0) entry.withBoth += 1;
    byType.set(key, entry);
  }
  return {
    rows: [...estimateRows].sort((a, b) => b.loggedHours - a.loggedHours).slice(0, 100),
    byType: [...byType.values()].map(({ estimates, logged, ...rest }) => ({
      ...rest,
      avgEstimate: estimates.length ? Math.round((estimates.reduce((a, b) => a + b, 0) / estimates.length) * 100) / 100 : null,
      avgLoggedHours: logged.length ? Math.round((logged.reduce((a, b) => a + b, 0) / logged.length) * 100) / 100 : null,
    })),
    missingEstimate: estimateRows.filter((row) => row.estimate === null && row.loggedHours > 0).slice(0, 50),
    missingLog: estimateRows.filter((row) => row.estimate !== null && row.loggedHours === 0).slice(0, 50),
  };
}
