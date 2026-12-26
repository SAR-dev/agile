import { and, asc, eq, isNull, or } from "drizzle-orm";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { savedFilters } from "@/db/schema/tickets";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { firstValues, type ParamRecord } from "@/lib/search-params";
import { now } from "@/lib/time";
import { activeChipsFromParams, chipsToParams } from "./filter-model";
import { boardViewParams, decodeSavedViewChips, MAX_FILTER_VALUES } from "./saved-view-params";
import type { SavedFilterInput } from "./schemas";

export type SavedFilterParams = ParamRecord;

export type SavedFilterView = {
  id: string;
  label: string;
  /** Full URL param record the view restores (A10). */
  params: SavedFilterParams;
  /** Legacy chip tokens derived from params, for older consumers. */
  chips: string[];
  /** Legacy search text (`params.q`), for older consumers. */
  query: string;
  shared: boolean;
  projectId: string | null;
  /** True when the caller created this filter (only creators can rename, unshare or delete it). */
  mine: boolean;
};

type StoredQuery = { version?: unknown; params?: unknown; chips?: unknown; query?: unknown };

function sanitizeParams(raw: unknown): SavedFilterParams {
  if (typeof raw !== "object" || raw === null) return {};
  const out: SavedFilterParams = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(out).length >= 40) break;
    if (key.length > 64) continue;
    const fits = (item: unknown): item is string => typeof item === "string" && item.length <= 500;
    if (fits(value)) out[key] = value;
    else if (Array.isArray(value)) out[key] = value.filter(fits).slice(0, MAX_FILTER_VALUES);
  }
  return out;
}

/** Converts a legacy `{chips, query}` row (tickets chips or A9 board chips) to a param record. */
function legacyToParams(stored: StoredQuery): SavedFilterParams {
  const chips = Array.isArray(stored.chips) ? stored.chips.filter((chip): chip is string => typeof chip === "string") : [];
  const query = typeof stored.query === "string" ? stored.query : "";
  const isBoardView = chips.some((chip) =>
    ["scope:", "group:", "label:", "type:", "epic:", "assignee:"].some((prefix) => chip.startsWith(prefix)),
  );
  if (isBoardView) {
    const decoded = decodeSavedViewChips(chips);
    return boardViewParams({
      scope: decoded.scope ?? "all",
      q: query,
      assigneeIds: decoded.assigneeIds ?? [],
      labels: decoded.labels ?? [],
      types: decoded.types ?? [],
      epics: decoded.epics ?? [],
      mine: decoded.mine ?? false,
      blocked: decoded.blocked ?? false,
      groupBy: decoded.groupBy ?? "none",
    });
  }
  return { ...chipsToParams(chips), ...(query ? { q: query } : {}) };
}

export function storedToParams(stored: Record<string, unknown>): SavedFilterParams {
  const record = stored as StoredQuery;
  if (record.version === 2) return sanitizeParams(record.params);
  return legacyToParams(record);
}

function toView(row: typeof savedFilters.$inferSelect, userId: string): SavedFilterView {
  const params = storedToParams(row.query);
  return {
    id: row.id,
    label: row.name,
    params,
    chips: activeChipsFromParams(firstValues(params)),
    query: firstValues(params).q ?? "",
    shared: row.shared,
    projectId: row.projectId,
    mine: row.userId === userId,
  };
}

async function assertProjectInWorkspace(ctx: Ctx, workspaceId: string, projectId: string): Promise<void> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  if (!project) throw new NotFoundError("Project not found");
  assertCan(ctx, "ticket:view", { workspaceId, projectId: project.id });
}

/**
 * Saved views for one project, or workspace-scope saved searches when
 * `projectId` is null/omitted (A10). Caller's own plus workspace-shared.
 */
export async function listSavedFilters(ctx: Ctx, workspaceId: string, projectId?: string | null): Promise<SavedFilterView[]> {
  assertCan(ctx, "ticket:view", { workspaceId });
  if (projectId) await assertProjectInWorkspace(ctx, workspaceId, projectId);
  const scope = projectId ? eq(savedFilters.projectId, projectId) : isNull(savedFilters.projectId);
  const rows = await db
    .select()
    .from(savedFilters)
    .where(and(eq(savedFilters.workspaceId, workspaceId), scope, or(eq(savedFilters.userId, ctx.userId), eq(savedFilters.shared, true))))
    .orderBy(asc(savedFilters.createdAt));
  return rows.map((row) => toView(row, ctx.userId));
}

/**
 * Saves (or overwrites, by name within its scope) one of the caller's views.
 * Input may carry the v2 param record or a legacy chips/query pair; storage
 * is always v2.
 */
export async function saveSavedFilter(ctx: Ctx, input: SavedFilterInput): Promise<SavedFilterView> {
  assertCan(ctx, "ticket:view", { workspaceId: input.workspaceId });
  const projectId = input.projectId ?? null;
  if (projectId) await assertProjectInWorkspace(ctx, input.workspaceId, projectId);
  const shared = input.shared ?? false;
  const params = "params" in input.query && input.query.params ? sanitizeParams(input.query.params) : legacyToParams(input.query);
  const stored = { version: 2, params };

  const row = await db.transaction(async (tx) => {
    const scope = projectId ? eq(savedFilters.projectId, projectId) : isNull(savedFilters.projectId);
    const [existing] = await tx
      .select()
      .from(savedFilters)
      .where(
        and(eq(savedFilters.userId, ctx.userId), eq(savedFilters.workspaceId, input.workspaceId), eq(savedFilters.name, input.name), scope),
      )
      .limit(1);
    if (existing) {
      const [updated] = await tx
        .update(savedFilters)
        .set({ query: stored, shared, updatedAt: now() })
        .where(eq(savedFilters.id, existing.id))
        .returning();
      return updated;
    }
    const [inserted] = await tx
      .insert(savedFilters)
      .values({
        workspaceId: input.workspaceId,
        projectId,
        userId: ctx.userId,
        name: input.name,
        query: stored,
        shared,
      })
      .onConflictDoNothing()
      .returning();
    if (inserted) return inserted;
    // Lost the create race to a concurrent save of the same name: overwrite
    // that row instead of surfacing the unique violation.
    const [winner] = await tx
      .select()
      .from(savedFilters)
      .where(
        and(eq(savedFilters.userId, ctx.userId), eq(savedFilters.workspaceId, input.workspaceId), eq(savedFilters.name, input.name), scope),
      )
      .limit(1);
    if (!winner) throw new NotFoundError("Saved filter could not be created");
    const [updatedRow] = await tx
      .update(savedFilters)
      .set({ query: stored, shared, updatedAt: now() })
      .where(eq(savedFilters.id, winner.id))
      .returning();
    return updatedRow;
  });
  if (!row) throw new NotFoundError("Saved filter could not be created");
  return toView(row, ctx.userId);
}

async function ownFilter(ctx: Ctx, workspaceId: string, id: string) {
  assertCan(ctx, "ticket:view", { workspaceId });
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
