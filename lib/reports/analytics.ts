import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueEvents as IE } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { issueTypes as IT, memberships as M, statuses as ST } from "@/db/schema/workspaces";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { formatIssueKey } from "@/lib/utils";
import type { StatusCategory } from "@/lib/workspaces/statuses";
import { agingReport } from "./aging";
import type { AnalyticsInputs, IssueRow } from "./analytics-context";
import type { AnalyticsData, AnalyticsFilters, CycleLeadStats } from "./analytics-types";
import { estimateVarianceReport } from "./estimate-variance";
import { sprintCommitmentReport } from "./sprint-commitment";
import { throughputReport } from "./throughput";
import { timeInStatusReport } from "./time-in-status";
import { buildTimeline, categoryForKey, daysBetween, firstEntryAt, median, percentile, type Segment, type StatusEvent } from "./timeline";
import { workloadReport } from "./workload";

export type * from "./analytics-types";

/** Hard cap on issues folded per report load; counts beyond this are newest-first only. */
const MAX_ISSUES = 5000;

function eventFromPayload(payload: Record<string, unknown> | null, at: Date, categoryByKey: Map<string, StatusCategory>): StatusEvent {
  const fromKey = typeof payload?.from === "string" ? payload.from : undefined;
  const toKey = typeof payload?.to === "string" ? payload.to : undefined;
  const fromCategory =
    typeof payload?.fromCategory === "string"
      ? (payload.fromCategory as StatusCategory)
      : categoryForKey(fromKey, undefined, categoryByKey);
  const toCategory =
    typeof payload?.toCategory === "string" ? (payload.toCategory as StatusCategory) : categoryForKey(toKey, undefined, categoryByKey);
  return { at, fromKey, toKey, fromCategory, toCategory };
}

/**
 * Loads every analytics section for a workspace in one pass: visible issues
 * (restricted projects hidden), their status timelines, then pure folds per
 * report. Each fold lives in its own module (`aging`, `throughput`,
 * `time-in-status`, `workload`, `sprint-commitment`, `estimate-variance`) over
 * the shared `AnalyticsInputs`. Definitions (see docs/decisions.md): cycle =
 * first "In progress" entry → first "Done" entry; lead = creation → first
 * "Done"; throughput and created-vs-resolved bucket the same first-done
 * instants by ISO week.
 */
export async function getAnalytics(ctx: Ctx, workspaceId: string, filters: AnalyticsFilters): Promise<AnalyticsData> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const agingDays = filters.agingDays ?? 14;
  const now = new Date();

  const [statusRows, typeRows, projectRows] = await Promise.all([
    db
      .select({ id: ST.id, key: ST.key, name: ST.name, category: ST.category, rank: ST.rank, archivedAt: ST.archivedAt })
      .from(ST)
      .where(eq(ST.workspaceId, workspaceId))
      .orderBy(asc(ST.rank)),
    db
      .select({ id: IT.id, key: IT.key, name: IT.name, archivedAt: IT.archivedAt })
      .from(IT)
      .where(eq(IT.workspaceId, workspaceId))
      .orderBy(asc(IT.name)),
    db.select({ id: P.id, key: P.key, name: P.name }).from(P).where(eq(P.workspaceId, workspaceId)).orderBy(asc(P.key)),
  ]);

  // Archived statuses and types are loaded too: existing issues and history
  // still reference them, and dropping them would misread those issues as
  // "To do" / "Task". They are hidden from filter options and empty rows below.
  const allVisibleProjects = projectRows.filter((project) => can(ctx, "project:view", { workspaceId, projectId: project.id }));
  const canView = filters.projectKey ? allVisibleProjects.filter((project) => project.key === filters.projectKey) : allVisibleProjects;
  const statusById = new Map(statusRows.map((row) => [row.id, row]));
  const categoryByKey = new Map(statusRows.map((row) => [row.key, row.category]));
  const typeById = new Map(typeRows.map((row) => [row.id, row]));

  const typeFilter = filters.typeKey ? typeRows.find((row) => row.key === filters.typeKey) : undefined;
  const issueWhere = [isNull(I.deletedAt)];
  if (canView.length > 0)
    issueWhere.push(
      inArray(
        I.projectId,
        canView.map((p) => p.id),
      ),
    );
  else issueWhere.push(sql`false`);
  if (filters.typeKey) {
    if (!typeFilter) issueWhere.push(sql`false`);
    else issueWhere.push(eq(I.typeId, typeFilter.id));
  }
  if (filters.assigneeId) issueWhere.push(eq(I.assigneeId, filters.assigneeId));

  const issueRows: IssueRow[] = await db
    .select({
      id: I.id,
      number: I.number,
      title: I.title,
      projectId: I.projectId,
      statusId: I.statusId,
      typeId: I.typeId,
      assigneeId: I.assigneeId,
      estimate: I.estimate,
      dueDate: I.dueDate,
      createdAt: I.createdAt,
      updatedAt: I.updatedAt,
      resolvedAt: I.resolvedAt,
    })
    .from(I)
    .where(and(...issueWhere))
    .orderBy(desc(I.createdAt))
    .limit(MAX_ISSUES + 1);
  const truncated = issueRows.length > MAX_ISSUES;
  const issues = truncated ? issueRows.slice(0, MAX_ISSUES) : issueRows;
  const projectKeyById = new Map(projectRows.map((row) => [row.id, row.key]));
  const refOf = (row: IssueRow) => {
    const projectKey = projectKeyById.get(row.projectId) ?? "";
    const key = formatIssueKey(projectKey, row.number);
    return { key, projectKey, number: row.number, title: row.title, href: `/w/${filters.workspaceSlug}/issues/${key}` };
  };

  // Status timelines.
  const timelines = new Map<string, Segment[]>();
  const ids = issues.map((row) => row.id);
  const eventsByIssue = new Map<string, StatusEvent[]>();
  if (ids.length > 0) {
    const eventRows = await db
      .select({ issueId: IE.issueId, payload: IE.payload, createdAt: IE.createdAt })
      .from(IE)
      .where(and(eq(IE.type, "status_changed"), inArray(IE.issueId, ids)))
      .orderBy(asc(IE.createdAt), asc(IE.id));
    for (const row of eventRows) {
      const list = eventsByIssue.get(row.issueId) ?? [];
      list.push(eventFromPayload(row.payload as Record<string, unknown>, row.createdAt, categoryByKey));
      eventsByIssue.set(row.issueId, list);
    }
  }
  for (const row of issues) {
    const status = statusById.get(row.statusId);
    timelines.set(
      row.id,
      buildTimeline({
        createdAt: row.createdAt,
        currentKey: status?.key ?? "todo",
        currentCategory: status?.category ?? "todo",
        events: eventsByIssue.get(row.id) ?? [],
        categoryByKey,
      }),
    );
  }
  const firstDoingAt = (row: IssueRow) => firstEntryAt(timelines.get(row.id) ?? [], "doing");
  const currentCategory = (row: IssueRow) => statusById.get(row.statusId)?.category ?? "todo";

  /**
   * First done instant per issue. When no done-entry event exists (created
   * directly in Done, or an import that rewrote the status without an event),
   * the synthesized timeline would say "created and done at once", so the
   * best recorded completion time wins instead: `resolved_at` (start of the
   * current done stint), else `updated_at`. `fromHistory` marks the ones
   * backed by real events; the rest are reported as partial history.
   */
  const doneAtByIssue = new Map<string, { at: Date; fromHistory: boolean }>();
  for (const row of issues) {
    const segments = timelines.get(row.id) ?? [];
    const hasDoneEvent = (eventsByIssue.get(row.id) ?? []).some((event) => event.toCategory === "done");
    let at = firstEntryAt(segments, "done");
    const fromHistory = hasDoneEvent;
    // Only a currently-done issue has a completion time to fall back to;
    // an open issue without a done segment simply has none.
    if (!fromHistory && (at || currentCategory(row) === "done")) {
      const fallback = row.resolvedAt ?? row.updatedAt;
      if (fallback && (!at || fallback > at)) at = fallback;
    }
    if (at) doneAtByIssue.set(row.id, { at, fromHistory });
  }

  // People (assignees + filter options) — workspace members only.
  const peopleRows = await db
    .select({ id: U.id, name: U.name, avatarKey: U.avatarKey })
    .from(U)
    .innerJoin(M, eq(M.userId, U.id))
    .where(eq(M.workspaceId, workspaceId))
    .orderBy(asc(U.name));
  const personById = new Map(peopleRows.map((row) => [row.id, row]));
  const personOf = (userId: string | null) => {
    if (!userId) return null;
    const person = personById.get(userId);
    return person
      ? { id: person.id, name: person.name, avatarUrl: avatarUrlFor(person) }
      : { id: userId, name: "Unknown", avatarUrl: null };
  };

  const openIssues = issues.filter((row) => currentCategory(row) !== "done");
  const inputs: AnalyticsInputs = {
    ctx,
    filters,
    now,
    agingDays,
    issues,
    openIssues,
    statusRows,
    statusById,
    typeRows,
    typeById,
    projectKeyById,
    canView,
    timelines,
    doneAtByIssue,
    refOf,
    personOf,
    firstDoingAt,
    currentCategory,
  };

  const aging = agingReport(inputs);

  // Cycle + lead time for issues first completed inside the window.
  const cycleValues: number[] = [];
  const leadValues: number[] = [];
  const scatter: CycleLeadStats["points"] = [];
  let doneInWindow = 0;
  let doneWithoutDoing = 0;
  let partialHistory = 0;
  for (const row of issues) {
    const done = doneAtByIssue.get(row.id);
    const doneAt = done?.at;
    if (!doneAt || doneAt < filters.from || doneAt >= filters.to) continue;
    doneInWindow += 1;
    if (done && !done.fromHistory) partialHistory += 1;
    const leadDays = daysBetween(row.createdAt, doneAt);
    leadValues.push(leadDays);
    const doingAt = firstDoingAt(row);
    if (doingAt && doingAt <= doneAt) {
      const cycleDays = daysBetween(doingAt, doneAt);
      cycleValues.push(cycleDays);
      scatter.push({ key: refOf(row).key, leadDays, cycleDays });
    } else {
      doneWithoutDoing += 1;
    }
  }
  const cycleLead: CycleLeadStats = {
    count: doneInWindow,
    doneWithoutDoing,
    partialHistory,
    cycleMedian: median(cycleValues),
    cycleP85: percentile(cycleValues, 85),
    leadMedian: median(leadValues),
    leadP85: percentile(leadValues, 85),
    points: scatter,
  };

  const { throughput, createdResolved } = throughputReport(inputs);
  const { timeInStatus, longestWaits } = timeInStatusReport(inputs);
  const workload = workloadReport(inputs);
  const sprintCommitment = await sprintCommitmentReport(inputs);
  const estimateVariance = await estimateVarianceReport(inputs);

  return {
    filters: {
      from: filters.from.toISOString(),
      to: filters.to.toISOString(),
      agingDays,
      totalIssues: issues.length,
      truncated,
    },
    aging,
    cycleLead,
    throughput,
    createdResolved,
    timeInStatus: timeInStatus.filter((row) => !row.archived || row.issues > 0),
    longestWaits,
    workload,
    sprintCommitment,
    estimateVariance,
    options: {
      projects: allVisibleProjects.map((p) => ({ key: p.key, name: p.name })),
      types: typeRows.filter((row) => !row.archivedAt).map((row) => ({ key: row.key, name: row.name })),
      people: peopleRows.map((row) => ({ id: row.id, name: row.name })),
    },
  };
}
