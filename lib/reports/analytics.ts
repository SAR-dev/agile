import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { issues as I, issueEvents as IE, worklogs as W } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { sprintIssueHistory as H, sprints as S } from "@/db/schema/sprints";
import { issueTypes as IT, memberships as M, statuses as ST } from "@/db/schema/workspaces";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { avatarUrlFor } from "@/lib/profile/avatar";
import { formatIssueKey } from "@/lib/utils";
import type { StatusCategory } from "@/lib/workspaces/statuses";
import {
  buildTimeline,
  categoryAt,
  categoryForKey,
  currentRunStart,
  daysBetween,
  daysInStatus,
  firstEntryAt,
  median,
  percentile,
  type Segment,
  type StatusEvent,
  weekStartOf,
  weekStarts,
} from "./timeline";

export type AnalyticsFilters = {
  /** Workspace slug for issue links (`/w/<slug>/issues/...`). */
  workspaceSlug: string;
  /** Restrict to one project key (visibility still applies). */
  projectKey?: string | null;
  /** Restrict to one issue-type key. */
  typeKey?: string | null;
  /** Restrict to one assignee (user id). */
  assigneeId?: string | null;
  /** Reporting window start (inclusive). */
  from: Date;
  /** Reporting window end (exclusive). */
  to: Date;
  /** Aging highlight threshold in days. */
  agingDays?: number;
};

export type IssueRef = { key: string; projectKey: string; number: number; title: string; href: string };

export type AgingGroup = {
  statusKey: string;
  statusName: string;
  category: StatusCategory;
  items: (IssueRef & {
    assignee: { id: string; name: string; avatarUrl?: string | null } | null;
    /** Days since work first started (or creation) — the sort order. */
    ageDays: number;
    /** Days in the current status-category run; a reopen restarts it. */
    currentDays: number;
    /** Highlighted on `currentDays` past the threshold, not the historical age. */
    stale: boolean;
  })[];
};

export type CycleLeadStats = {
  count: number;
  doneWithoutDoing: number;
  /** Finished issues with no done-entry event whose completion came from resolved_at/updated_at. */
  partialHistory: number;
  cycleMedian: number | null;
  cycleP85: number | null;
  leadMedian: number | null;
  leadP85: number | null;
  points: { key: string; leadDays: number; cycleDays: number }[];
};

export type ThroughputPoint = { week: string; total: number; byType: Record<string, number> };
export type CreatedResolvedPoint = { week: string; created: number; resolved: number; open: number };

export type TimeInStatusRow = {
  statusKey: string;
  statusName: string;
  category: StatusCategory;
  totalDays: number;
  medianDays: number | null;
  issues: number;
  archived?: boolean;
};

export type LongestWait = IssueRef & { statusName: string; days: number; assigneeName: string | null };

export type WorkloadRow = {
  userId: string | null;
  name: string;
  avatarUrl?: string | null;
  open: number;
  points: number;
  overdue: number;
  dueSoon: number;
};

export type SprintCommitmentRow = {
  sprintId: string;
  projectKey: string;
  sprintName: string;
  state: "active" | "completed";
  planned: number;
  added: number;
  removed: number;
  completed: number;
  carriedOver: number;
  plannedPoints: number;
  completedPoints: number;
};

export type EstimateRow = IssueRef & { typeName: string; estimate: number | null; loggedHours: number };

export type EstimateVariance = {
  rows: EstimateRow[];
  byType: {
    typeKey: string;
    typeName: string;
    issues: number;
    withBoth: number;
    avgEstimate: number | null;
    avgLoggedHours: number | null;
  }[];
  missingEstimate: EstimateRow[];
  missingLog: EstimateRow[];
};

export type AnalyticsData = {
  filters: { from: string; to: string; agingDays: number; totalIssues: number; truncated: boolean };
  aging: AgingGroup[];
  cycleLead: CycleLeadStats;
  throughput: { types: { key: string; name: string }[]; points: ThroughputPoint[] };
  createdResolved: CreatedResolvedPoint[];
  timeInStatus: TimeInStatusRow[];
  longestWaits: LongestWait[];
  workload: WorkloadRow[];
  sprintCommitment: SprintCommitmentRow[];
  estimateVariance: EstimateVariance;
  /** Filter options for the report filter bar. */
  options: {
    projects: { key: string; name: string }[];
    types: { key: string; name: string }[];
    people: { id: string; name: string }[];
  };
};

/** Hard cap on issues folded per report load; counts beyond this are newest-first only. */
const MAX_ISSUES = 5000;
const DAY_MS = 86_400_000;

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

type IssueRow = {
  id: string;
  number: number;
  title: string;
  projectId: string;
  statusId: string;
  typeId: string;
  assigneeId: string | null;
  estimate: string | null;
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Start of the current done stint; null when not done. Used only when history is missing. */
  resolvedAt: Date | null;
};

/**
 * Loads every analytics section for a workspace in one pass: visible issues
 * (restricted projects hidden), their status timelines, then pure folds per
 * report. Definitions (see docs/decisions.md): cycle = first "In progress"
 * entry → first "Done" entry; lead = creation → first "Done"; throughput and
 * created-vs-resolved bucket the same first-done instants by ISO week.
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
  const refOf = (row: IssueRow): IssueRef => {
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

  // Aging work in progress: open issues by time since work started.
  const openIssues = issues.filter((row) => currentCategory(row) !== "done");
  const agingGroups = new Map<string, AgingGroup>();
  for (const row of openIssues) {
    const startedAt = firstDoingAt(row) ?? row.createdAt;
    const ageDays = daysBetween(startedAt, now);
    const currentDays = daysBetween(currentRunStart(timelines.get(row.id) ?? []) ?? row.createdAt, now);
    const status = statusById.get(row.statusId);
    const groupKey = status?.key ?? "todo";
    const group = agingGroups.get(groupKey) ?? {
      statusKey: groupKey,
      statusName: status?.name ?? "To do",
      category: status?.category ?? "todo",
      items: [],
    };
    // Sort by historical age, but a reopened ticket is only stale if the
    // CURRENT run is long: it just received attention.
    group.items.push({ ...refOf(row), assignee: personOf(row.assigneeId), ageDays, currentDays, stale: currentDays > agingDays });
    agingGroups.set(groupKey, group);
  }
  const statusRank = new Map(statusRows.map((row, index) => [row.key, index]));
  const aging = [...agingGroups.values()]
    .map((group) => ({ ...group, items: group.items.sort((a, b) => b.ageDays - a.ageDays).slice(0, 50) }))
    .sort((a, b) => (statusRank.get(a.statusKey) ?? 0) - (statusRank.get(b.statusKey) ?? 0));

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

  // Weekly buckets shared by throughput + created-vs-resolved.
  const weeks = weekStarts(filters.from, filters.to);
  const throughputTypes = typeRows.filter((row) => issues.some((issue) => issue.typeId === row.id));
  const throughputPoints: ThroughputPoint[] = weeks.map((week) => ({ week, total: 0, byType: {} }));
  const weekIndex = new Map(weeks.map((week, index) => [week, index]));
  const createdResolved: CreatedResolvedPoint[] = weeks.map((week) => ({ week, created: 0, resolved: 0, open: 0 }));
  let openAtStart = 0;
  for (const row of issues) {
    if (row.createdAt < filters.from) {
      const category = categoryAt(timelines.get(row.id) ?? [], filters.from);
      if (category && category !== "done") openAtStart += 1;
    }
    // Weeks are whole Mondays, so the first/last week can reach outside the
    // window: only count instants that are inside it.
    const inWindow = (at: Date) => at >= filters.from && at < filters.to;
    const createdWeek = inWindow(row.createdAt) ? weekIndex.get(weekStartOf(row.createdAt)) : undefined;
    if (createdWeek !== undefined) createdResolved[createdWeek].created += 1;
    const doneAt = doneAtByIssue.get(row.id)?.at;
    if (doneAt && inWindow(doneAt)) {
      const doneWeek = weekIndex.get(weekStartOf(doneAt));
      if (doneWeek !== undefined) {
        createdResolved[doneWeek].resolved += 1;
        throughputPoints[doneWeek].total += 1;
        const typeKey = typeById.get(row.typeId)?.key ?? "task";
        throughputPoints[doneWeek].byType[typeKey] = (throughputPoints[doneWeek].byType[typeKey] ?? 0) + 1;
      }
    }
  }
  let runningOpen = openAtStart;
  for (const point of createdResolved) {
    runningOpen += point.created - point.resolved;
    point.open = Math.max(0, runningOpen);
  }

  // Time in status (window-clamped) + longest current waits.
  // The window end may be in the future (the page passes end-of-today), but an
  // open segment has only lasted until now.
  const timeWindowEnd = filters.to.getTime() > now.getTime() ? now : filters.to;
  const timeInStatus: TimeInStatusRow[] = statusRows.map((status) => {
    const perIssue: number[] = [];
    let total = 0;
    for (const row of issues) {
      const days = daysInStatus(timelines.get(row.id) ?? [], status.key, filters.from, timeWindowEnd);
      if (days > 0) {
        perIssue.push(days);
        total += days;
      }
    }
    return {
      statusKey: status.key,
      statusName: status.name,
      category: status.category,
      totalDays: Math.round(total * 100) / 100,
      medianDays: median(perIssue),
      issues: perIssue.length,
      archived: status.archivedAt !== null,
    };
  });
  const longestWaits: LongestWait[] = openIssues
    .map((row) => {
      const segments = timelines.get(row.id) ?? [];
      const currentStart = segments.at(-1)?.from ?? row.createdAt;
      return {
        ...refOf(row),
        statusName: statusById.get(row.statusId)?.name ?? "To do",
        days: daysBetween(currentStart, now),
        assigneeName: personOf(row.assigneeId)?.name ?? null,
      };
    })
    .sort((a, b) => b.days - a.days)
    .slice(0, 10);

  // Workload by assignee (open work only; unassigned pinned last).
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weekEnd = new Date(todayStart.getTime() + 7 * DAY_MS);
  const workloadMap = new Map<string | null, WorkloadRow>();
  for (const row of openIssues) {
    const entry = workloadMap.get(row.assigneeId) ?? {
      userId: row.assigneeId,
      name: personOf(row.assigneeId)?.name ?? "Unassigned",
      avatarUrl: personOf(row.assigneeId)?.avatarUrl ?? null,
      open: 0,
      points: 0,
      overdue: 0,
      dueSoon: 0,
    };
    entry.open += 1;
    entry.points += row.estimate ? Number(row.estimate) : 0;
    if (row.dueDate) {
      const due = new Date(`${row.dueDate}T00:00:00Z`);
      if (due < todayStart) entry.overdue += 1;
      else if (due <= weekEnd) entry.dueSoon += 1;
    }
    workloadMap.set(row.assigneeId, entry);
  }
  const workload = [...workloadMap.values()].sort((a, b) => {
    if (a.userId === null) return 1;
    if (b.userId === null) return -1;
    return b.open - a.open;
  });

  // Sprint commitment across recent sprints.
  // Only started sprints carry commitment data. Planned ones have a null
  // `started_at`, which sorts first under DESC and would fill the 12 slots.
  const sprintRows =
    canView.length === 0
      ? []
      : await db
          .select({ id: S.id, projectId: S.projectId, name: S.name, state: S.state, startDate: S.startDate, startedAt: S.startedAt })
          .from(S)
          .where(
            and(
              inArray(
                S.projectId,
                canView.map((p) => p.id),
              ),
              inArray(S.state, ["active", "completed"]),
            ),
          )
          .orderBy(sql`${S.startedAt} desc nulls last`, desc(S.createdAt))
          .limit(12);
  let sprintCommitment: SprintCommitmentRow[] = [];
  if (sprintRows.length > 0) {
    const historyRows = await db
      .select({
        sprintId: H.sprintId,
        issueId: H.issueId,
        addedAt: H.addedAt,
        removedAt: H.removedAt,
        outcome: H.outcome,
        estimateAtAdd: H.estimateAtAdd,
        estimateAtEnd: H.estimateAtEnd,
      })
      .from(H)
      .where(
        inArray(
          H.sprintId,
          sprintRows.map((s) => s.id),
        ),
      );
    // Current category for active-sprint completions (outcome not stamped yet).
    const historyIssueIds = [...new Set(historyRows.map((row) => row.issueId))];
    const categoryByIssue = new Map<string, StatusCategory>();
    if (historyIssueIds.length > 0) {
      const memberRows = await db.select({ id: I.id, statusId: I.statusId }).from(I).where(inArray(I.id, historyIssueIds));
      for (const member of memberRows) categoryByIssue.set(member.id, statusById.get(member.statusId)?.category ?? "todo");
    }
    const inScopeIssue = new Set(issues.map((row) => row.id));
    for (const sprint of sprintRows) {
      const boundary = sprint.startedAt ?? (sprint.startDate ? new Date(`${sprint.startDate}T00:00:00Z`) : new Date(0));
      const row: SprintCommitmentRow = {
        sprintId: sprint.id,
        projectKey: projectKeyById.get(sprint.projectId) ?? "",
        sprintName: sprint.name,
        state: sprint.state === "active" ? "active" : "completed",
        planned: 0,
        added: 0,
        removed: 0,
        completed: 0,
        carriedOver: 0,
        plannedPoints: 0,
        completedPoints: 0,
      };
      for (const history of historyRows.filter((h) => h.sprintId === sprint.id)) {
        if (!inScopeIssue.has(history.issueId)) continue;
        const points = (value: string | null) => (value ? Number(value) : 0);
        if (history.addedAt < boundary) {
          row.planned += 1;
          row.plannedPoints += points(history.estimateAtAdd);
        } else {
          row.added += 1;
        }
        if (history.removedAt && history.outcome === null) row.removed += 1;
        const completed =
          history.outcome === "completed" ||
          (sprint.state === "active" && !history.removedAt && categoryByIssue.get(history.issueId) === "done");
        if (completed) {
          row.completed += 1;
          row.completedPoints += points(history.estimateAtEnd ?? history.estimateAtAdd);
        }
        if (history.outcome === "incomplete_to_backlog" || history.outcome === "incomplete_to_sprint") row.carriedOver += 1;
      }
      sprintCommitment.push(row);
    }
    // Sprints with no in-scope history (e.g. sprints whose issues were all
    // deleted) carry no commitment signal — skip zero rows.
    sprintCommitment = sprintCommitment.filter((row) => row.planned + row.added + row.removed + row.completed + row.carriedOver > 0);
  }

  // Estimate vs logged time (points vs hours are different units — reported side by side).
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
  const estimateVariance: EstimateVariance = {
    rows: [...estimateRows].sort((a, b) => b.loggedHours - a.loggedHours).slice(0, 100),
    byType: [...byType.values()].map(({ estimates, logged, ...rest }) => ({
      ...rest,
      avgEstimate: estimates.length ? Math.round((estimates.reduce((a, b) => a + b, 0) / estimates.length) * 100) / 100 : null,
      avgLoggedHours: logged.length ? Math.round((logged.reduce((a, b) => a + b, 0) / logged.length) * 100) / 100 : null,
    })),
    missingEstimate: estimateRows.filter((row) => row.estimate === null && row.loggedHours > 0).slice(0, 50),
    missingLog: estimateRows.filter((row) => row.estimate !== null && row.loggedHours === 0).slice(0, 50),
  };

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
    throughput: {
      types: throughputTypes.map((row) => ({ key: row.key, name: row.name })),
      points: throughputPoints,
    },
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
