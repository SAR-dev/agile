import { and, asc, eq, or } from "drizzle-orm";
import { db } from "@/db/index";
import { savedFilters } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import type { SavedFilterInput } from "./schemas";

export type SavedFilterView = {
  id: string;
  label: string;
  chips: string[];
  query: string;
  shared: boolean;
  /** True when the caller created this filter (only creators can rename, unshare or delete it). */
  mine: boolean;
};

function toView(row: typeof savedFilters.$inferSelect, userId: string): SavedFilterView {
  return { id: row.id, label: row.name, chips: row.query.chips, query: row.query.query, shared: row.shared, mine: row.userId === userId };
}

async function assertProjectInWorkspace(ctx: Ctx, workspaceId: string, projectId: string): Promise<void> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, "issue:view", { workspaceId, projectId: project.id });
}

/** The caller's own saved filters plus views other members shared with the workspace. */
export async function listSavedFilters(ctx: Ctx, workspaceId: string, projectId: string): Promise<SavedFilterView[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  await assertProjectInWorkspace(ctx, workspaceId, projectId);
  const rows = await db
    .select()
    .from(savedFilters)
    .where(and(eq(savedFilters.projectId, projectId), or(eq(savedFilters.userId, ctx.userId), eq(savedFilters.shared, true))))
    .orderBy(asc(savedFilters.createdAt));
  return rows.map((row) => toView(row, ctx.userId));
}

/** Saves (or overwrites, by name) one of the caller's filters for a project. */
export async function saveSavedFilter(ctx: Ctx, input: SavedFilterInput): Promise<SavedFilterView> {
  assertCan(ctx, "issue:view", { workspaceId: input.workspaceId });
  await assertProjectInWorkspace(ctx, input.workspaceId, input.projectId);
  const shared = input.shared ?? false;
  const [row] = await db
    .insert(savedFilters)
    .values({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      userId: ctx.userId,
      name: input.name,
      query: input.query,
      shared,
    })
    .onConflictDoUpdate({
      target: [savedFilters.userId, savedFilters.projectId, savedFilters.name],
      set: { query: input.query, shared, updatedAt: now() },
    })
    .returning();
  if (!row) throw new NotFoundError("Saved filter could not be created");
  return toView(row, ctx.userId);
}

async function ownFilter(ctx: Ctx, workspaceId: string, id: string) {
  assertCan(ctx, "issue:view", { workspaceId });
  const [row] = await db
    .select()
    .from(savedFilters)
    .where(and(eq(savedFilters.id, id), eq(savedFilters.userId, ctx.userId), eq(savedFilters.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Saved filter not found");
  return row;
}

/** Only the creator can delete a saved view, shared or not. */
export async function deleteSavedFilter(ctx: Ctx, workspaceId: string, id: string): Promise<{ id: string }> {
  const row = await ownFilter(ctx, workspaceId, id);
  await db.delete(savedFilters).where(eq(savedFilters.id, row.id));
  return { id: row.id };
}

/** Only the creator can share or unshare their view. */
export async function setSavedFilterShared(ctx: Ctx, workspaceId: string, id: string, shared: boolean): Promise<SavedFilterView> {
  const row = await ownFilter(ctx, workspaceId, id);
  const [updated] = await db.update(savedFilters).set({ shared, updatedAt: now() }).where(eq(savedFilters.id, row.id)).returning();
  if (!updated) throw new NotFoundError("Saved filter not found");
  return toView(updated, ctx.userId);
}
