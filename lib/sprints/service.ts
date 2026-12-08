import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/index";
import { issues as I, issueEvents as IE } from "@/db/schema/issues";
import { projects as P } from "@/db/schema/projects";
import { sprintIssueHistory as H, sprints as S } from "@/db/schema/sprints";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { formatDate } from "@/lib/format/date";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";

export type ActiveSprintView = {
  id: string;
  name: string;
  goal: string | null;
  /** ISO date strings from the `date` columns (`YYYY-MM-DD`), or null when unset. */
  startDate: string | null;
  endDate: string | null;
  incompleteCount: number;
  totalPoints: number;
  completedPoints: number;
};

/**
 * The project's active sprint with board summary stats, or null when the
 * project has no active sprint. Read-only; lifecycle changes live in this service.
 */
export async function getActiveSprint(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ActiveSprintView | null> {
  assertCan(ctx, "issue:view", { workspaceId });
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) return null;
  const [sprint] = await db
    .select()
    .from(S)
    .where(and(eq(S.projectId, project.id), eq(S.state, "active")))
    .limit(1);
  if (!sprint) return null;
  const [stats] = await db
    .select({
      incomplete: count(sql`case when ${I.status} <> 'done' then 1 end`),
      points: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completedPoints: sql<number>`coalesce(sum(${I.estimate}) filter (where ${I.status} = 'done'), 0)`.mapWith(Number),
    })
    .from(I)
    .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
  return {
    id: sprint.id,
    name: sprint.name,
    goal: sprint.goal,
    startDate: sprint.startDate,
    endDate: sprint.endDate,
    incompleteCount: stats?.incomplete ?? 0,
    totalPoints: stats?.points ?? 0,
    completedPoints: stats?.completedPoints ?? 0,
  };
}

export type ActiveSprintCard = {
  projectId: string;
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  /** Whole days until the end date; null when the sprint has no end date. */
  daysLeft: number | null;
  pointsCommitted: number;
  pointsCompleted: number;
};

function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const end = new Date(`${date}T00:00:00Z`).getTime();
  if (Number.isNaN(end)) return null;
  return Math.ceil((end - Date.now()) / 86_400_000);
}

/** Every project's active sprint with its point totals — the home page's sprint cards. */
export async function listActiveForWorkspace(ctx: Ctx, workspaceId: string): Promise<ActiveSprintCard[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const rows = await db
    .select({
      projectId: S.projectId,
      id: S.id,
      name: S.name,
      startDate: S.startDate,
      endDate: S.endDate,
      committed: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completed: sql<number>`coalesce(sum(${I.estimate}) filter (where ${I.status} = 'done'), 0)`.mapWith(Number),
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .leftJoin(I, and(eq(I.sprintId, S.id), isNull(I.deletedAt)))
    .where(and(eq(P.workspaceId, workspaceId), eq(S.state, "active")))
    .groupBy(S.id)
    .orderBy(asc(S.startDate));
  return rows.map((row) => ({
    projectId: row.projectId,
    id: row.id,
    name: row.name,
    startDate: row.startDate,
    endDate: row.endDate,
    daysLeft: daysUntil(row.endDate),
    pointsCommitted: row.committed,
    pointsCompleted: row.completed,
  }));
}

export type SprintStats = {
  id: string;
  name: string;
  goal: string | null;
  startDate: string | null;
  endDate: string | null;
  state: "planned" | "active" | "completed";
  issueCount: number;
  openCount: number;
  pointsCommitted: number;
  pointsCompleted: number;
};

/** Every sprint in a project with issue and point totals — the sprint list page. */
export async function listForProject(ctx: Ctx, workspaceId: string, projectKey: string): Promise<SprintStats[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const rows = await db
    .select({
      id: S.id,
      name: S.name,
      goal: S.goal,
      startDate: S.startDate,
      endDate: S.endDate,
      state: S.state,
      issueCount: count(I.id),
      openCount: sql<number>`count(${I.id}) filter (where ${I.status} <> 'done')`.mapWith(Number),
      committed: sql<number>`coalesce(sum(${I.estimate}), 0)`.mapWith(Number),
      completed: sql<number>`coalesce(sum(${I.estimate}) filter (where ${I.status} = 'done'), 0)`.mapWith(Number),
    })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .leftJoin(I, and(eq(I.sprintId, S.id), isNull(I.deletedAt)))
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey)))
    .groupBy(S.id)
    // Active first, then planned, then completed; scheduled sprints before undated ones.
    .orderBy(
      sql`case ${S.state} when 'active' then 0 when 'planned' then 1 else 2 end`,
      sql`${S.startDate} asc nulls last`,
      sql`${S.createdAt} asc`,
    );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    goal: row.goal,
    startDate: row.startDate,
    endDate: row.endDate,
    state: row.state,
    issueCount: row.issueCount,
    openCount: row.openCount,
    pointsCommitted: row.committed,
    pointsCompleted: row.completed,
  }));
}

/** One sprint inside a project, or null — the sprint report. */
export async function getSprintScoped(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
): Promise<typeof S.$inferSelect | null> {
  assertCan(ctx, "issue:view", { workspaceId });
  // Route params are untrusted: a non-UUID id must be a 404, not a Postgres error.
  if (!z.uuid().safeParse(sprintId).success) return null;
  const [row] = await db
    .select({ sprint: S })
    .from(S)
    .innerJoin(P, eq(P.id, S.projectId))
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, projectKey), eq(S.id, sprintId)))
    .limit(1);
  return row?.sprint ?? null;
}

/* ------------------------------ lifecycle ------------------------------ */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type SprintInput = {
  name: string;
  goal?: string | null;
  /** `YYYY-MM-DD`, or null to leave the date unset. */
  startDate?: string | null;
  endDate?: string | null;
};

export type CompleteSprintInput = {
  /** Where unfinished issues go when the sprint closes. */
  destination: "backlog" | "next_sprint" | "new_sprint";
  /** Required for `next_sprint`. */
  nextSprintId?: string;
  /** Required for `new_sprint`. */
  newSprintName?: string;
};

export type CompleteSprintResult = {
  sprintId: string;
  /** Issues that were already done and stay in this sprint's history. */
  completed: number;
  /** Unfinished issues that were moved. */
  moved: number;
  /** The sprint the unfinished issues now belong to, when there is one. */
  targetSprintId: string | null;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalize(input: SprintInput): { name: string; goal: string | null; startDate: string | null; endDate: string | null } {
  const name = input.name.trim();
  if (!name) throw new ValidationError("Sprint name is required", { name: "required" });
  if (name.length > 80) throw new ValidationError("Sprint name must be 80 characters or fewer", { name: "too_long" });
  const date = (value: string | null | undefined, field: string) => {
    if (!value) return null;
    if (!DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
      throw new ValidationError("That is not a date", { [field]: "invalid" });
    }
    return value;
  };
  const startDate = date(input.startDate, "startDate");
  const endDate = date(input.endDate, "endDate");
  if (startDate && endDate && startDate > endDate) {
    throw new ValidationError("The end date is before the start date", { endDate: "invalid" });
  }
  return { name, goal: input.goal?.trim() || null, startDate, endDate };
}

async function projectScoped(ctx: Ctx, workspaceId: string, projectKey: string) {
  assertCan(ctx, "project:view", { workspaceId });
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.key, projectKey), eq(P.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  return project;
}

async function sprintScoped(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string) {
  const project = await projectScoped(ctx, workspaceId, projectKey);
  const [sprint] = await db
    .select()
    .from(S)
    .where(and(eq(S.id, sprintId), eq(S.projectId, project.id)))
    .limit(1);
  if (!sprint) throw new NotFoundError("Sprint not found");
  return { project, sprint };
}

async function statsOf(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<SprintStats> {
  const rows = await listForProject(ctx, workspaceId, projectKey);
  const found = rows.find((row) => row.id === sprintId);
  if (!found) throw new NotFoundError("Sprint not found");
  return found;
}

/** Plan a sprint. New sprints always start as `planned`. */
export async function createSprint(ctx: Ctx, workspaceId: string, projectKey: string, input: SprintInput): Promise<SprintStats> {
  assertCan(ctx, "sprint:create", { workspaceId });
  const project = await projectScoped(ctx, workspaceId, projectKey);
  const values = normalize(input);
  const [row] = await db
    .insert(S)
    .values({ projectId: project.id, ...values })
    .returning({ id: S.id });
  if (!row) throw new NotFoundError("Sprint could not be created");
  return statsOf(ctx, workspaceId, projectKey, row.id);
}

/** Rename or re-date a sprint; state changes only through start and complete. */
export async function updateSprint(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
  input: SprintInput,
): Promise<SprintStats> {
  assertCan(ctx, "sprint:manage", { workspaceId });
  const { sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  if (sprint.state === "completed") throw new ValidationError("A completed sprint cannot be edited");
  await db.update(S).set(normalize(input)).where(eq(S.id, sprint.id));
  return statsOf(ctx, workspaceId, projectKey, sprint.id);
}

/** Only a sprint that never ran can be deleted; issues are never deleted with it. */
export async function deleteSprint(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<{ id: string }> {
  assertCan(ctx, "sprint:manage", { workspaceId });
  const { sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  if (sprint.state !== "planned") throw new ValidationError("Only a sprint that has not started can be deleted");
  const [assigned] = await db
    .select({ id: I.id })
    .from(I)
    .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)))
    .limit(1);
  if (assigned) throw new ValidationError("Move its issues out of the sprint before deleting it", { sprintId: "not_empty" });
  await db.delete(S).where(eq(S.id, sprint.id));
  return { id: sprint.id };
}

/** `planned → active`. One active sprint per project, by design. */
export async function startSprint(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<SprintStats> {
  assertCan(ctx, "sprint:start", { workspaceId });
  const { project, sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  if (sprint.state === "completed") throw new ValidationError("That sprint is already completed");
  if (sprint.state !== "active") {
    const [active] = await db
      .select({ id: S.id, name: S.name })
      .from(S)
      .where(and(eq(S.projectId, project.id), eq(S.state, "active")))
      .limit(1);
    if (active) throw new ValidationError(`"${active.name}" is already active. Complete it first.`, { state: "conflict" });
    await db.update(S).set({ state: "active", startedAt: now() }).where(eq(S.id, sprint.id));
  }
  return statsOf(ctx, workspaceId, projectKey, sprint.id);
}

/**
 * `active → completed`. Unfinished issues move to the backlog, an existing sprint or
 * a brand-new one, and every issue in the sprint gets its `sprint_issue_history` row
 * closed with an outcome — that table is what velocity and the burndown read.
 */
export async function completeSprint(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  sprintId: string,
  input: CompleteSprintInput,
): Promise<CompleteSprintResult> {
  assertCan(ctx, "sprint:complete", { workspaceId });
  const { project, sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);
  if (sprint.state === "completed") throw new ValidationError("That sprint is already completed");
  if (sprint.state !== "active") throw new ValidationError("Start the sprint before completing it");

  let targetSprintId: string | null = null;
  if (input.destination === "next_sprint") {
    if (!input.nextSprintId) throw new ValidationError("Choose the sprint to move unfinished issues to", { nextSprintId: "required" });
    const [target] = await db
      .select({ id: S.id, state: S.state })
      .from(S)
      .where(and(eq(S.id, input.nextSprintId), eq(S.projectId, project.id)))
      .limit(1);
    if (!target) throw new NotFoundError("Sprint not found");
    if (target.state === "completed") throw new ValidationError("A completed sprint cannot receive issues");
    targetSprintId = target.id;
  } else if (input.destination === "new_sprint") {
    const values = normalize({ name: input.newSprintName ?? `${sprint.name} follow-up` });
    const [created] = await db
      .insert(S)
      .values({ projectId: project.id, ...values })
      .returning({ id: S.id });
    if (!created) throw new NotFoundError("Sprint could not be created");
    targetSprintId = created.id;
  }

  const members = await db
    .select({ id: I.id, status: I.status, estimate: I.estimate })
    .from(I)
    .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
  const unfinished = members.filter((issue) => issue.status !== "done");
  const stamp = now();

  await db.transaction(async (tx) => {
    if (unfinished.length > 0) {
      await tx
        .update(I)
        .set({ sprintId: targetSprintId })
        .where(and(eq(I.sprintId, sprint.id), ne(I.status, "done"), isNull(I.deletedAt)));
    }
    for (const issue of members) {
      const outcome =
        issue.status === "done" ? "completed" : input.destination === "backlog" ? "incomplete_to_backlog" : "incomplete_to_sprint";
      const closed = await tx
        .update(H)
        .set({ removedAt: stamp, outcome, estimateAtEnd: issue.estimate })
        .where(and(eq(H.sprintId, sprint.id), eq(H.issueId, issue.id), isNull(H.removedAt)))
        .returning({ id: H.id });
      if (closed.length === 0) {
        // Issues assigned before history existed (or straight from the seed).
        await tx.insert(H).values({
          sprintId: sprint.id,
          issueId: issue.id,
          addedAt: sprint.startedAt ?? sprint.createdAt,
          removedAt: stamp,
          outcome,
          estimateAtAdd: issue.estimate,
          estimateAtEnd: issue.estimate,
        });
      }
    }
    await tx.update(S).set({ state: "completed", completedAt: stamp }).where(eq(S.id, sprint.id));
  });

  return {
    sprintId: sprint.id,
    completed: members.length - unfinished.length,
    moved: unfinished.length,
    targetSprintId,
  };
}

/** An issue entering a sprint opens a history row; leaving closes it. */
export async function recordSprintJoin(tx: Tx, sprintId: string, issueId: string, estimate: string | null): Promise<void> {
  await tx
    .update(H)
    .set({ removedAt: now() })
    .where(and(eq(H.issueId, issueId), isNull(H.removedAt)));
  await tx.insert(H).values({ sprintId, issueId, addedAt: now(), estimateAtAdd: estimate });
}

export async function recordSprintLeave(tx: Tx, issueId: string): Promise<void> {
  await tx
    .update(H)
    .set({ removedAt: now() })
    .where(and(eq(H.issueId, issueId), isNull(H.removedAt)));
}

export type BurndownPoint = { day: string; ideal: number; actual: number | null };

/**
 * Simple burndown built from history: committed points minus everything finished by
 * that day. Completion dates come from the `status_changed → done` event, falling
 * back to `updatedAt` for issues whose transition predates the event log. Days after
 * today carry no actual value while the sprint is still running.
 */
export async function sprintBurndown(ctx: Ctx, workspaceId: string, projectKey: string, sprintId: string): Promise<BurndownPoint[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const { sprint } = await sprintScoped(ctx, workspaceId, projectKey, sprintId);

  const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
  const start = sprint.startDate ?? dateOnly(sprint.startedAt ?? sprint.createdAt);
  const end = sprint.endDate ?? dateOnly(sprint.completedAt ?? new Date());
  if (start > end) return [];

  // Everything that ever belonged to this sprint defines its scope.
  const historyIssueIds = (await db.select({ issueId: H.issueId }).from(H).where(eq(H.sprintId, sprint.id))).map((row) => row.issueId);
  const current = await db
    .select({ id: I.id, estimate: I.estimate, status: I.status, updatedAt: I.updatedAt })
    .from(I)
    .where(and(eq(I.sprintId, sprint.id), isNull(I.deletedAt)));
  const scope = new Map(current.map((row) => [row.id, row]));
  const missing = [...new Set(historyIssueIds)].filter((id) => !scope.has(id));
  if (missing.length > 0) {
    const rows = await db
      .select({ id: I.id, estimate: I.estimate, status: I.status, updatedAt: I.updatedAt })
      .from(I)
      .where(inArray(I.id, missing));
    for (const row of rows) scope.set(row.id, row);
  }

  const issueIds = [...scope.keys()];
  if (issueIds.length === 0) return [];
  const points = (id: string) => Number(scope.get(id)?.estimate ?? 0);
  const committed = issueIds.reduce((sum, id) => sum + points(id), 0);
  if (committed <= 0) return [];

  // Earliest "done" per issue; the event log is the history, `updatedAt` the fallback.
  const finishedAt = new Map<string, Date>();
  const events = await db
    .select({ issueId: IE.issueId, payload: IE.payload, createdAt: IE.createdAt })
    .from(IE)
    .where(and(inArray(IE.issueId, issueIds), eq(IE.type, "status_changed")));
  for (const event of events) {
    if (event.payload.to !== "done") continue;
    const previous = finishedAt.get(event.issueId);
    if (!previous || event.createdAt < previous) finishedAt.set(event.issueId, event.createdAt);
  }
  for (const id of issueIds) {
    const row = scope.get(id);
    if (row?.status === "done" && !finishedAt.has(id)) finishedAt.set(id, row.updatedAt);
  }

  const days: string[] = [];
  for (let cursor = new Date(`${start}T00:00:00Z`); cursor <= new Date(`${end}T00:00:00Z`); cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (cursor.getUTCDay() !== 0 && cursor.getUTCDay() !== 6) days.push(cursor.toISOString().slice(0, 10));
  }
  if (days.length === 0) return [];

  const today = dateOnly(new Date());
  const lastActual = sprint.state === "completed" ? days.length - 1 : days.lastIndexOf(today);
  return days.map((day, index) => {
    const closedBy = [...finishedAt.entries()].filter(([, at]) => dateOnly(at) <= day).reduce((sum, [id]) => sum + points(id), 0);
    return {
      day: formatDate(day),
      ideal: Math.round(committed * (1 - index / Math.max(1, days.length - 1)) * 10) / 10,
      actual: index <= lastActual ? Math.round((committed - closedBy) * 10) / 10 : null,
    };
  });
}
