import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { tickets } from "@/db/schema/tickets";
import { statuses } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { STATUS_COLORS, type StatusColor } from "@/lib/workspaces/status-colors";

export type StatusCategory = "todo" | "doing" | "done";
export type { StatusColor };
export type StatusView = {
  id: string;
  key: string;
  name: string;
  category: StatusCategory;
  color: StatusColor;
  rank: string | null;
  archived: boolean;
};

export const DEFAULT_STATUSES: { key: string; name: string; category: StatusCategory; color: StatusColor; rank: string }[] = [
  { key: "todo", name: "To do", category: "todo", color: "todo", rank: "a0" },
  { key: "in_progress", name: "In progress", category: "doing", color: "progress", rank: "a1" },
  { key: "done", name: "Done", category: "done", color: "done", rank: "a2" },
];

type StatusRow = typeof statuses.$inferSelect;

function toView(row: StatusRow): StatusView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    category: row.category,
    color: STATUS_COLORS.find((color) => color === row.color) ?? "todo",
    rank: row.rank,
    archived: row.archivedAt !== null,
  };
}

/** Seeds the three defaults for a workspace that has none yet (idempotent). */
export async function ensureDefaultStatuses(workspaceId: string): Promise<void> {
  for (const def of DEFAULT_STATUSES) {
    await db
      .insert(statuses)
      .values({ workspaceId, key: def.key, name: def.name, category: def.category, color: def.color, rank: def.rank })
      .onConflictDoNothing({ target: [statuses.workspaceId, statuses.key] });
  }
}

async function activeOrdered(workspaceId: string): Promise<StatusRow[]> {
  return db
    .select()
    .from(statuses)
    .where(and(eq(statuses.workspaceId, workspaceId), isNull(statuses.archivedAt)))
    .orderBy(sql`${statuses.rank} ASC NULLS LAST`, asc(statuses.createdAt));
}

/** Active statuses for display, seeding defaults on first use. */
export async function listStatuses(ctx: Ctx, workspaceId: string, opts: { includeArchived?: boolean } = {}): Promise<StatusView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  await ensureDefaultStatuses(workspaceId);
  if (!opts.includeArchived) return (await activeOrdered(workspaceId)).map(toView);
  const rows = await db
    .select()
    .from(statuses)
    .where(eq(statuses.workspaceId, workspaceId))
    .orderBy(sql`${statuses.rank} ASC NULLS LAST`, asc(statuses.createdAt));
  return rows.map(toView);
}

/** All statuses (including archived) keyed by status key; caller must have asserted. */
export async function statusesByKey(workspaceId: string): Promise<Map<string, StatusRow>> {
  const rows = await db.select().from(statuses).where(eq(statuses.workspaceId, workspaceId));
  return new Map(rows.map((row) => [row.key, row]));
}

/** Resolves a status key to its row, or null (unknown or archived unless allowed). */
export async function resolveStatus(workspaceId: string, key: string, allowArchived = false): Promise<StatusRow | null> {
  const [row] = await db
    .select()
    .from(statuses)
    .where(and(eq(statuses.workspaceId, workspaceId), eq(statuses.key, key)))
    .limit(1);
  if (!row) return null;
  if (row.archivedAt && !allowArchived) return null;
  return row;
}

/** The status new tickets start in: the first active `todo`-category status by rank. */
export async function defaultStatus(workspaceId: string): Promise<StatusRow> {
  await ensureDefaultStatuses(workspaceId);
  const rows = await activeOrdered(workspaceId);
  const found = rows.find((row) => row.category === "todo") ?? rows[0] ?? null;
  if (!found) throw new NotFoundError("No active status");
  return found;
}

function slugifyName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "status";
}

async function lastActiveRank(workspaceId: string): Promise<string | null> {
  const rows = await activeOrdered(workspaceId);
  return rows.at(-1)?.rank ?? null;
}

export async function createStatus(
  ctx: Ctx,
  workspaceId: string,
  input: { name: string; category: StatusCategory; color?: StatusColor },
): Promise<StatusView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await ensureDefaultStatuses(workspaceId);
  const existing = await statusesByKey(workspaceId);
  let key = slugifyName(input.name);
  let suffix = 2;
  while (existing.has(key)) key = `${slugifyName(input.name)}-${suffix++}`;
  const rank = rankBetween(await lastActiveRank(workspaceId), null);
  // Retry on the unique (workspace, key) constraint for concurrent creates.
  let row: typeof statuses.$inferSelect | undefined;
  for (let attempt = 0; attempt < 20 && !row; attempt += 1) {
    [row] = await db
      .insert(statuses)
      .values({
        workspaceId,
        key,
        name: input.name,
        category: input.category,
        color: input.color ?? (input.category === "doing" ? "progress" : input.category),
        rank,
      })
      .onConflictDoNothing({ target: [statuses.workspaceId, statuses.key] })
      .returning();
    if (!row) key = `${slugifyName(input.name)}-${suffix++}`;
  }
  if (!row) throw new ValidationError("Status could not be created");
  return toView(row);
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function scopedStatus(workspaceId: string, statusId: string, executor: Executor = db): Promise<StatusRow> {
  const [row] = await executor
    .select()
    .from(statuses)
    .where(and(eq(statuses.id, statusId), eq(statuses.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Status not found");
  return row;
}

async function assertNotLastInCategory(workspaceId: string, row: StatusRow, executor: Executor = db): Promise<void> {
  if (row.archivedAt) return;
  const others = await executor
    .select({ id: statuses.id })
    .from(statuses)
    .where(and(eq(statuses.workspaceId, workspaceId), eq(statuses.category, row.category), isNull(statuses.archivedAt)));
  if (others.length <= 1) {
    throw new ValidationError("A workspace needs at least one active status in each category", { category: "last" });
  }
}

export async function updateStatus(
  ctx: Ctx,
  workspaceId: string,
  statusId: string,
  input: { name?: string; category?: StatusCategory; color?: StatusColor },
): Promise<StatusView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  // Advisory lock serializes category edits per workspace so the
  // last-active-status check and its write cannot interleave.
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`workspace-statuses:${workspaceId}`}))`);
    const row = await scopedStatus(workspaceId, statusId, tx);
    if (input.category && input.category !== row.category) await assertNotLastInCategory(workspaceId, row, tx);
    const [updated] = await tx
      .update(statuses)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        updatedAt: now(),
      })
      .where(eq(statuses.id, row.id))
      .returning();
    if (!updated) throw new NotFoundError("Status not found");
    // Category flips must re-evaluate resolved_at for this status's tickets
    // (the trigger only fires on status_id changes, so todo->done would
    // otherwise never stamp them).
    if (input.category && input.category !== row.category) {
      await tx
        .update(tickets)
        .set({
          resolvedAt: sql`case when ${input.category} = 'done' then coalesce(${tickets.resolvedAt}, now()) else null end`,
        })
        .where(eq(tickets.statusId, row.id));
    }
    return toView(updated);
  });
}

export async function archiveStatus(ctx: Ctx, workspaceId: string, statusId: string): Promise<StatusView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`workspace-statuses:${workspaceId}`}))`);
    const row = await scopedStatus(workspaceId, statusId, tx);
    if (row.archivedAt) return toView(row);
    await assertNotLastInCategory(workspaceId, row, tx);
    const [used] = await tx.select({ id: tickets.id }).from(tickets).where(eq(tickets.statusId, row.id)).limit(1);
    if (used) throw new ValidationError("Move tickets out of this status first", { statusId: "in use" });
    const [updated] = await tx.update(statuses).set({ archivedAt: now(), updatedAt: now() }).where(eq(statuses.id, row.id)).returning();
    if (!updated) throw new NotFoundError("Status not found");
    return toView(updated);
  });
}

/** Brings an archived status back into use. */
export async function restoreStatus(ctx: Ctx, workspaceId: string, statusId: string): Promise<StatusView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedStatus(workspaceId, statusId);
  if (!row.archivedAt) return toView(row);
  const [updated] = await db.update(statuses).set({ archivedAt: null, updatedAt: now() }).where(eq(statuses.id, row.id)).returning();
  if (!updated) throw new NotFoundError("Status not found");
  return toView(updated);
}

/** Reassigns ranks so active statuses appear in the given order. */
export async function reorderStatuses(ctx: Ctx, workspaceId: string, orderedIds: string[]): Promise<StatusView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await ensureDefaultStatuses(workspaceId);
  const active = await activeOrdered(workspaceId);
  const activeIds = new Set(active.map((row) => row.id));
  if (orderedIds.length !== active.length || orderedIds.some((id) => !activeIds.has(id))) {
    throw new ValidationError("Order must list every active status exactly once", { orderedIds: "mismatch" });
  }
  await db.transaction(async (tx) => {
    let previous: string | null = null;
    for (const id of orderedIds) {
      const rank = rankBetween(previous, null);
      await tx.update(statuses).set({ rank, updatedAt: now() }).where(eq(statuses.id, id));
      previous = rank;
    }
  });
  return (await activeOrdered(workspaceId)).map(toView);
}
