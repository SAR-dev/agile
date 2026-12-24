import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projectReleases } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { statuses } from "@/db/schema/workspaces";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import * as projectService from "./service";

export type ReleaseState = "planned" | "active" | "released" | "archived";

export type ReleaseView = {
  id: string;
  name: string;
  state: ReleaseState;
  startDate: string | null;
  releaseDate: string | null;
};

type ReleaseRow = typeof projectReleases.$inferSelect;

function toView(row: ReleaseRow): ReleaseView {
  return {
    id: row.id,
    name: row.name,
    state: row.state,
    startDate: row.startDate ?? null,
    releaseDate: row.releaseDate ?? null,
  };
}

/** Forward-only lifecycle; archiving is possible from any state, and an archived release can be restored to planned. */
const TRANSITIONS: Record<ReleaseState, ReleaseState[]> = {
  planned: ["active", "archived"],
  active: ["released", "archived"],
  released: ["archived"],
  archived: ["planned"],
};

function assertTransition(from: ReleaseState, to: ReleaseState) {
  if (from === to) return;
  if (!TRANSITIONS[from].includes(to)) {
    throw new ValidationError(`A ${from} release cannot become ${to}`, { state: "invalid transition" });
  }
}

function assertDates(startDate: string | null | undefined, releaseDate: string | null | undefined) {
  if (startDate && releaseDate && startDate > releaseDate) {
    throw new ValidationError("Start date must be on or before the release date", { startDate: "after release date" });
  }
}

async function scopedRelease(projectId: string, releaseId: string): Promise<ReleaseRow> {
  const [row] = await db
    .select()
    .from(projectReleases)
    .where(and(eq(projectReleases.id, releaseId), eq(projectReleases.projectId, projectId)))
    .limit(1);
  if (!row) throw new NotFoundError("Release not found");
  return row;
}

async function assertNameFree(projectId: string, name: string, exceptId?: string) {
  const [existing] = await db
    .select({ id: projectReleases.id })
    .from(projectReleases)
    .where(and(eq(projectReleases.projectId, projectId), eq(projectReleases.name, name)))
    .limit(1);
  if (existing && existing.id !== exceptId) throw new ValidationError("A release with this name already exists", { name: "taken" });
}

/** All releases for one project, earliest start first (undated last). */
export async function listReleases(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ReleaseView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const rows = await db
    .select()
    .from(projectReleases)
    .where(eq(projectReleases.projectId, project.id))
    .orderBy(sql`${projectReleases.startDate} ASC NULLS LAST`, asc(projectReleases.releaseDate), asc(projectReleases.createdAt));
  return rows.map(toView);
}

export type ReleaseProgress = { total: number; done: number };

/**
 * Ticket totals per release for one project in a single grouped query (done means a
 * done-category status). Releases without tickets are absent; callers default to zero.
 */
export async function releaseTicketCounts(ctx: Ctx, workspaceId: string, projectKey: string): Promise<Map<string, ReleaseProgress>> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const rows = await db
    .select({
      releaseId: tickets.releaseId,
      total: sql<number>`count(*)`.mapWith(Number),
      done: sql<number>`count(*) filter (where ${statuses.category} = 'done')`.mapWith(Number),
    })
    .from(tickets)
    .leftJoin(statuses, eq(statuses.id, tickets.statusId))
    .where(and(eq(tickets.projectId, project.id), isNull(tickets.deletedAt), sql`${tickets.releaseId} is not null`))
    .groupBy(tickets.releaseId);
  const counts = new Map<string, ReleaseProgress>();
  for (const row of rows) if (row.releaseId) counts.set(row.releaseId, { total: row.total, done: row.done });
  return counts;
}

export async function createRelease(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  input: { name: string; state?: ReleaseState; startDate?: string | null; releaseDate?: string | null },
): Promise<ReleaseView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  assertDates(input.startDate, input.releaseDate);
  await assertNameFree(project.id, input.name);
  const [row] = await db
    .insert(projectReleases)
    .values({
      projectId: project.id,
      name: input.name,
      state: input.state ?? "planned",
      startDate: input.startDate ?? null,
      releaseDate: input.releaseDate ?? null,
    })
    .onConflictDoNothing({ target: [projectReleases.projectId, projectReleases.name] })
    .returning();
  if (!row) throw new ValidationError("A release with this name already exists", { name: "taken" });
  return toView(row);
}

export async function updateRelease(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  releaseId: string,
  input: { name?: string; state?: ReleaseState; startDate?: string | null; releaseDate?: string | null },
): Promise<ReleaseView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const row = await scopedRelease(project.id, releaseId);
  if (input.state !== undefined) assertTransition(row.state, input.state);
  assertDates(
    input.startDate === undefined ? row.startDate : input.startDate,
    input.releaseDate === undefined ? row.releaseDate : input.releaseDate,
  );
  if (input.name !== undefined && input.name !== row.name) await assertNameFree(project.id, input.name, row.id);
  let updated: ReleaseRow | undefined;
  try {
    [updated] = await db
      .update(projectReleases)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
        ...(input.releaseDate !== undefined ? { releaseDate: input.releaseDate } : {}),
        updatedAt: now(),
      })
      .where(eq(projectReleases.id, row.id))
      .returning();
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError("A release with this name already exists", { name: "taken" });
    throw error;
  }
  if (!updated) throw new NotFoundError("Release not found");
  return toView(updated);
}
