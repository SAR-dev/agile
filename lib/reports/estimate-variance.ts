import { and, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { worklogs as W } from "@/db/schema/issues";
import type { AnalyticsInputs } from "./analytics-context";
import type { EstimateRow, EstimateVariance } from "./analytics-types";

/**
 * Estimate vs logged time, reported side by side because points and hours are
 * different units: per issue, per type (averages only over rows that have the
 * value) and the rows missing one side.
 */
export async function estimateVarianceReport({ issues, typeById, refOf }: AnalyticsInputs): Promise<EstimateVariance> {
  const ids = issues.map((row) => row.id);
  const loggedByIssue = new Map<string, number>();
  if (ids.length > 0) {
    const logRows = await db
      .select({ issueId: W.issueId, minutes: sql<number>`coalesce(sum(${W.minutes}), 0)` })
      .from(W)
      .where(and(inArray(W.issueId, ids), isNull(W.deletedAt)))
      .groupBy(W.issueId);
    for (const row of logRows) loggedByIssue.set(row.issueId, Number(row.minutes));
  }
  const estimateRows: EstimateRow[] = issues.map((row) => ({
    ...refOf(row),
    typeName: typeById.get(row.typeId)?.name ?? "Task",
    estimate: row.estimate ? Number(row.estimate) : null,
    loggedHours: Math.round(((loggedByIssue.get(row.id) ?? 0) / 60) * 100) / 100,
  }));
  const estimateByIssueId = new Map(issues.map((row, index) => [row.id, estimateRows[index]]));
  type ByTypeEntry = { typeKey: string; typeName: string; issues: number; withBoth: number; estimates: number[]; logged: number[] };
  const byType = new Map<string, ByTypeEntry>();
  for (const row of issues) {
    const type = typeById.get(row.typeId);
    const key = type?.key ?? "task";
    const entry = byType.get(key) ?? {
      typeKey: key,
      typeName: type?.name ?? "Task",
      issues: 0,
      withBoth: 0,
      estimates: [] as number[],
      logged: [] as number[],
    };
    const mine = estimateByIssueId.get(row.id);
    entry.issues += 1;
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
