import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { issues } from "@/db/schema/issues";
import { issueTypes } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";

export type ParentRule = "none" | "epic_child" | "subtask" | "any";

export type IssueTypeView = {
  id: string;
  key: string;
  name: string;
  /** Type-dot token set: story | bug | task | epic. */
  color: string;
  parentRule: ParentRule;
  rank: string | null;
  archived: boolean;
};

export const DEFAULT_TYPES: { key: string; name: string; color: string; parentRule: ParentRule; rank: string }[] = [
  { key: "epic", name: "Epic", color: "epic", parentRule: "none", rank: "a0" },
  { key: "story", name: "Story", color: "story", parentRule: "epic_child", rank: "a1" },
  { key: "task", name: "Task", color: "task", parentRule: "epic_child", rank: "a2" },
  { key: "bug", name: "Bug", color: "bug", parentRule: "epic_child", rank: "a3" },
  { key: "subtask", name: "Subtask", color: "task", parentRule: "subtask", rank: "a4" },
];

type TypeRow = typeof issueTypes.$inferSelect;

function toView(row: TypeRow): IssueTypeView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    color: row.color,
    parentRule: row.parentRule,
    rank: row.rank,
    archived: row.archivedAt !== null,
  };
}

/** Seeds the five default types for a workspace that has none yet (idempotent). */
export async function ensureDefaultTypes(workspaceId: string): Promise<void> {
  for (const def of DEFAULT_TYPES) {
    await db
      .insert(issueTypes)
      .values({ workspaceId, key: def.key, name: def.name, color: def.color, parentRule: def.parentRule, rank: def.rank })
      .onConflictDoNothing({ target: [issueTypes.workspaceId, issueTypes.key] });
  }
}

async function activeOrdered(workspaceId: string): Promise<TypeRow[]> {
  return db
    .select()
    .from(issueTypes)
    .where(and(eq(issueTypes.workspaceId, workspaceId), isNull(issueTypes.archivedAt)))
    .orderBy(sql`${issueTypes.rank} ASC NULLS LAST`, asc(issueTypes.createdAt));
}

/** Active types for display, seeding defaults on first use. */
export async function listTypes(ctx: Ctx, workspaceId: string, opts: { includeArchived?: boolean } = {}): Promise<IssueTypeView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  await ensureDefaultTypes(workspaceId);
  if (!opts.includeArchived) return (await activeOrdered(workspaceId)).map(toView);
  const rows = await db
    .select()
    .from(issueTypes)
    .where(eq(issueTypes.workspaceId, workspaceId))
    .orderBy(sql`${issueTypes.rank} ASC NULLS LAST`, asc(issueTypes.createdAt));
  return rows.map(toView);
}

/** All types (including archived) keyed by type key; caller must have asserted. */
export async function typesByKey(workspaceId: string): Promise<Map<string, TypeRow>> {
  const rows = await db.select().from(issueTypes).where(eq(issueTypes.workspaceId, workspaceId));
  return new Map(rows.map((row) => [row.key, row]));
}

/** Resolves a type key to its row, or null (unknown or archived unless allowed). */
export async function resolveType(workspaceId: string, key: string, allowArchived = false): Promise<TypeRow | null> {
  const [row] = await db
    .select()
    .from(issueTypes)
    .where(and(eq(issueTypes.workspaceId, workspaceId), eq(issueTypes.key, key)))
    .limit(1);
  if (!row) return null;
  if (row.archivedAt && !allowArchived) return null;
  return row;
}

/** The type new issues start in: `task` when present, else the first active type. */
export async function defaultType(workspaceId: string): Promise<TypeRow> {
  await ensureDefaultTypes(workspaceId);
  const rows = await activeOrdered(workspaceId);
  const found = rows.find((row) => row.key === "task") ?? rows[0] ?? null;
  if (!found) throw new NotFoundError("No active issue type");
  return found;
}

function slugifyName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "type";
}

export async function createType(
  ctx: Ctx,
  workspaceId: string,
  input: { name: string; color?: string; parentRule: ParentRule },
): Promise<IssueTypeView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await ensureDefaultTypes(workspaceId);
  const existing = await typesByKey(workspaceId);
  let key = slugifyName(input.name);
  let suffix = 2;
  while (existing.has(key)) key = `${slugifyName(input.name)}-${suffix++}`;
  const active = await activeOrdered(workspaceId);
  const [row] = await db
    .insert(issueTypes)
    .values({
      workspaceId,
      key,
      name: input.name,
      color: input.color ?? "task",
      parentRule: input.parentRule,
      rank: rankBetween(active.at(-1)?.rank ?? null, null),
    })
    .returning();
  if (!row) throw new ValidationError("Issue type could not be created");
  return toView(row);
}

async function scopedType(workspaceId: string, typeId: string): Promise<TypeRow> {
  const [row] = await db
    .select()
    .from(issueTypes)
    .where(and(eq(issueTypes.id, typeId), eq(issueTypes.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new NotFoundError("Issue type not found");
  return row;
}

export async function updateType(
  ctx: Ctx,
  workspaceId: string,
  typeId: string,
  input: { name?: string; color?: string; parentRule?: ParentRule },
): Promise<IssueTypeView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedType(workspaceId, typeId);
  const [updated] = await db
    .update(issueTypes)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      ...(input.parentRule !== undefined ? { parentRule: input.parentRule } : {}),
      updatedAt: now(),
    })
    .where(eq(issueTypes.id, row.id))
    .returning();
  if (!updated) throw new NotFoundError("Issue type not found");
  return toView(updated);
}

export async function archiveType(ctx: Ctx, workspaceId: string, typeId: string): Promise<IssueTypeView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedType(workspaceId, typeId);
  if (row.archivedAt) return toView(row);
  const [used] = await db.select({ id: issues.id }).from(issues).where(eq(issues.typeId, row.id)).limit(1);
  if (used) throw new ValidationError("Move issues off this type first", { typeId: "in use" });
  const [updated] = await db.update(issueTypes).set({ archivedAt: now(), updatedAt: now() }).where(eq(issueTypes.id, row.id)).returning();
  if (!updated) throw new NotFoundError("Issue type not found");
  return toView(updated);
}

export async function restoreType(ctx: Ctx, workspaceId: string, typeId: string): Promise<IssueTypeView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const row = await scopedType(workspaceId, typeId);
  if (!row.archivedAt) return toView(row);
  const [updated] = await db.update(issueTypes).set({ archivedAt: null, updatedAt: now() }).where(eq(issueTypes.id, row.id)).returning();
  if (!updated) throw new NotFoundError("Issue type not found");
  return toView(updated);
}

/** Reassigns ranks so active types appear in the given order. */
export async function reorderTypes(ctx: Ctx, workspaceId: string, orderedIds: string[]): Promise<IssueTypeView[]> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  await ensureDefaultTypes(workspaceId);
  const active = await activeOrdered(workspaceId);
  const activeIds = new Set(active.map((row) => row.id));
  if (orderedIds.length !== active.length || orderedIds.some((id) => !activeIds.has(id))) {
    throw new ValidationError("Order must list every active type exactly once", { orderedIds: "mismatch" });
  }
  await db.transaction(async (tx) => {
    let previous: string | null = null;
    for (const id of orderedIds) {
      const rank = rankBetween(previous, null);
      await tx.update(issueTypes).set({ rank, updatedAt: now() }).where(eq(issueTypes.id, id));
      previous = rank;
    }
  });
  return (await activeOrdered(workspaceId)).map(toView);
}
