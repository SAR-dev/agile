import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { users as U } from "@/db/schema/identity";
import { projects as P } from "@/db/schema/projects";
import { sprints as S } from "@/db/schema/sprints";
import { memberships as M } from "@/db/schema/workspaces";
import { logger } from "@/lib/logger";
import { can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { completeSprint, createSprint } from "./lifecycle";

/**
 * Cycle automation (B6): projects with `cycle_enabled` get one planned sprint
 * kept ahead on cadence, and an active sprint past its end date is completed
 * by the daily worker, rolling unfinished work into that next planned sprint
 * (or the backlog when none can be created). Starting a sprint stays manual —
 * the dialogs remain the override. All dates are `YYYY-MM-DD` (UTC).
 */

type SprintRow = typeof S.$inferSelect;
type ProjectRow = typeof P.$inferSelect;

export type CycleRunResult = { projects: number; created: number; completed: number; skipped: number };

function addDays(iso: string, days: number): string {
  const date = new Date(Date.parse(`${iso}T00:00:00Z`));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The `[start, end]` window for the next auto-created sprint. */
export function nextCycleWindow(lastEnd: string | null, cycleWeeks: number, today: string): { startDate: string; endDate: string } {
  const afterLast = lastEnd ? addDays(lastEnd, 1) : today;
  const startDate = afterLast < today ? today : afterLast;
  return { startDate, endDate: addDays(startDate, cycleWeeks * 7 - 1) };
}

/** `Sprint 12` → `Sprint 13`; a name without a trailing number gains the sprint count + 1. */
export function nextSprintName(latestName: string | null, sprintCount: number): string {
  if (!latestName) return "Sprint 1";
  const match = /^(.*?)(\d+)\s*$/.exec(latestName.trim());
  if (match) return `${match[1] ?? ""}${Number(match[2]) + 1}`;
  return `${latestName.trim()} ${sprintCount + 1}`;
}

function byStartThenCreated(a: SprintRow, b: SprintRow): number {
  if (a.startDate && b.startDate && a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
  if (a.startDate && !b.startDate) return -1;
  if (!a.startDate && b.startDate) return 1;
  return a.createdAt.getTime() - b.createdAt.getTime();
}

async function projectSprints(projectId: string): Promise<SprintRow[]> {
  return db.select().from(S).where(eq(S.projectId, projectId)).orderBy(desc(S.createdAt));
}

/** Candidate actors in order: the project lead, then workspace owners, then members (earliest first). */
async function actorCandidates(project: ProjectRow): Promise<string[]> {
  const rows = await db
    .select({ userId: M.userId, role: M.role, joinedAt: M.joinedAt })
    .from(M)
    .innerJoin(U, eq(U.id, M.userId))
    .where(and(eq(M.workspaceId, project.workspaceId), isNull(U.deactivatedAt)))
    .orderBy(M.joinedAt);
  const sorted = [...rows].sort((a, b) => {
    const rank = (role: string) => (role === "owner" ? 0 : 1);
    return rank(a.role) - rank(b.role) || a.joinedAt.getTime() - b.joinedAt.getTime();
  });
  const ids = sorted.map((row) => row.userId);
  if (project.leadId && ids.includes(project.leadId)) return [project.leadId, ...ids.filter((id) => id !== project.leadId)];
  return ids;
}

/**
 * The first candidate whose own context may create and complete sprints in
 * this project. A lead who cannot see a restricted project, or is only a
 * viewer there, is skipped instead of failing the project every day.
 */
async function pickActorCtx(project: ProjectRow): Promise<Awaited<ReturnType<typeof loadCtxForUser>> | null> {
  const scope = { workspaceId: project.workspaceId, projectId: project.id };
  for (const userId of (await actorCandidates(project)).slice(0, 10)) {
    const ctx = await loadCtxForUser(userId);
    if (ctx.memberships.has(project.workspaceId) && can(ctx, "sprint:create", scope) && can(ctx, "sprint:complete", scope)) return ctx;
  }
  return null;
}

/** Session advisory lock per project: two concurrent cycle runs (worker + sweep route) must not both create the next planned sprint. */
async function withProjectCycleLock<T>(projectId: string, run: () => Promise<T>): Promise<T> {
  const client = await db.$client.connect();
  try {
    await client.query("select pg_advisory_lock(hashtextextended($1, 0))", [`sprint-cycle:${projectId}`]);
    return await run();
  } finally {
    await client.query("select pg_advisory_unlock(hashtextextended($1, 0))", [`sprint-cycle:${projectId}`]).catch(() => undefined);
    client.release();
  }
}

/** Ensure the project has a planned sprint next in line; creates the contiguous next cycle when it has none. */
async function ensurePlanned(ctx: Awaited<ReturnType<typeof loadCtxForUser>>, project: ProjectRow, today: string) {
  return withProjectCycleLock(project.id, () => ensurePlannedUnlocked(ctx, project, today));
}

async function ensurePlannedUnlocked(ctx: Awaited<ReturnType<typeof loadCtxForUser>>, project: ProjectRow, today: string) {
  const sprints = await projectSprints(project.id);
  const planned = sprints.filter((sprint) => sprint.state === "planned").sort(byStartThenCreated)[0];
  if (planned) return { sprint: planned, created: false };
  const active = sprints.find((sprint) => sprint.state === "active");
  // An undated active sprint has no cadence anchor; leave its future to a human.
  if (active && !active.endDate) return { sprint: null, created: false };
  const lastEnd = sprints.reduce<string | null>((latest, sprint) => {
    if (!sprint.endDate) return latest;
    return !latest || sprint.endDate > latest ? sprint.endDate : latest;
  }, null);
  const latest = [...sprints].sort(
    (a, b) =>
      (b.endDate ?? b.startDate ?? "").localeCompare(a.endDate ?? a.startDate ?? "") || b.createdAt.getTime() - a.createdAt.getTime(),
  )[0];
  const window = nextCycleWindow(lastEnd, project.cycleWeeks, today);
  const createdSprint = await createSprint(ctx, project.workspaceId, project.key, {
    name: nextSprintName(latest?.name ?? null, sprints.length),
    startDate: window.startDate,
    endDate: window.endDate,
  });
  const [row] = await db.select().from(S).where(eq(S.id, createdSprint.id)).limit(1);
  return { sprint: row ?? null, created: true };
}

async function runForProject(project: ProjectRow, today: string): Promise<{ created: boolean; completed: boolean; skipped: boolean }> {
  const ctx = await pickActorCtx(project);
  if (!ctx) return { created: false, completed: false, skipped: true };

  const sprints = await projectSprints(project.id);
  const active = sprints.find((sprint) => sprint.state === "active");
  if (active && !active.endDate) return { created: false, completed: false, skipped: true };

  const ended = active?.endDate !== undefined && active?.endDate !== null && active.endDate < today;
  if (ended && active) {
    const next = await ensurePlanned(ctx, project, today);
    if (next.sprint) {
      await completeSprint(ctx, project.workspaceId, project.key, active.id, { destination: "next_sprint", nextSprintId: next.sprint.id });
    } else {
      await completeSprint(ctx, project.workspaceId, project.key, active.id, { destination: "backlog" });
    }
    return { created: next.created, completed: true, skipped: false };
  }

  const next = await ensurePlanned(ctx, project, today);
  return { created: next.created, completed: false, skipped: !next.sprint };
}

/** Daily worker entry point (worker → /api/jobs/sprint-cycles). Safe to re-run: creates and completions are idempotent. */
export async function runCycleAutomation(today = new Date()): Promise<CycleRunResult> {
  const todayISO = today.toISOString().slice(0, 10);
  const projects = await db
    .select()
    .from(P)
    .where(and(eq(P.cycleEnabled, true), isNull(P.archivedAt)));
  const result: CycleRunResult = { projects: projects.length, created: 0, completed: 0, skipped: 0 };
  for (const project of projects) {
    try {
      const outcome = await runForProject(project, todayISO);
      if (outcome.created) result.created += 1;
      if (outcome.completed) result.completed += 1;
      if (outcome.skipped) result.skipped += 1;
    } catch (error) {
      result.skipped += 1;
      logger.error({ err: error, projectId: project.id, projectKey: project.key }, "cycle automation failed for project");
    }
  }
  return result;
}
