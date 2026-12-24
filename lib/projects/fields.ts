import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { projectFields } from "@/db/schema/projects";
import { ticketFieldValues } from "@/db/schema/tickets";
import { memberships } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import type { Tx } from "@/lib/tickets/types";
import { now } from "@/lib/time";
import * as projectService from "./service";

export type FieldKind = "text" | "number" | "select" | "user" | "date" | "checkbox";

export type ProjectFieldView = {
  id: string;
  key: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  options: string[] | null;
  rank: string | null;
  archived: boolean;
};

type FieldRow = typeof projectFields.$inferSelect;

function toView(row: FieldRow): ProjectFieldView {
  return {
    id: row.id,
    key: row.key,
    label: row.label,
    kind: row.kind,
    required: row.required,
    options: row.options,
    rank: row.rank,
    archived: row.archivedAt !== null,
  };
}

async function activeOrdered(projectId: string, executor: typeof db | Tx = db): Promise<FieldRow[]> {
  return executor
    .select()
    .from(projectFields)
    .where(and(eq(projectFields.projectId, projectId), isNull(projectFields.archivedAt)))
    .orderBy(sql`${projectFields.rank} ASC NULLS LAST`, asc(projectFields.createdAt));
}

/** Active custom fields for one project, in display order. */
export async function listFields(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ProjectFieldView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  return (await activeOrdered(project.id)).map(toView);
}

/** All fields including archived, for settings screens. */
export async function listAllFields(ctx: Ctx, workspaceId: string, projectKey: string): Promise<ProjectFieldView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const rows = await db
    .select()
    .from(projectFields)
    .where(eq(projectFields.projectId, project.id))
    .orderBy(sql`${projectFields.rank} ASC NULLS LAST`, asc(projectFields.createdAt));
  return rows.map(toView);
}

function slugifyLabel(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "field";
}

function normalizeOptions(kind: FieldKind, options: string[] | undefined): string[] | null {
  if (kind !== "select") return null;
  const cleaned = [...new Set((options ?? []).map((option) => option.trim()).filter(Boolean))];
  if (cleaned.length === 0) throw new ValidationError("A select field needs at least one option", { options: "required" });
  if (cleaned.some((option) => option.length > 80))
    throw new ValidationError("Options must be 80 characters or fewer", { options: "too_long" });
  return cleaned;
}

export async function createField(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  input: { label: string; kind: FieldKind; required?: boolean; options?: string[] },
): Promise<ProjectFieldView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const existing = await db.select({ key: projectFields.key }).from(projectFields).where(eq(projectFields.projectId, project.id));
  const keys = new Set(existing.map((row) => row.key));
  let key = slugifyLabel(input.label);
  let suffix = 2;
  while (keys.has(key)) key = `${slugifyLabel(input.label)}-${suffix++}`;
  const active = await activeOrdered(project.id);
  const rank = rankBetween(active.at(-1)?.rank ?? null, null);
  // Retry on the unique (project, key) constraint: a concurrent create may
  // have claimed the slug the snapshot above suggested.
  let row: typeof projectFields.$inferSelect | undefined;
  for (let attempt = 0; attempt < 20 && !row; attempt += 1) {
    [row] = await db
      .insert(projectFields)
      .values({
        projectId: project.id,
        key,
        label: input.label,
        kind: input.kind,
        required: input.required ?? false,
        options: normalizeOptions(input.kind, input.options),
        rank,
      })
      .onConflictDoNothing({ target: [projectFields.projectId, projectFields.key] })
      .returning();
    if (!row) key = `${slugifyLabel(input.label)}-${suffix++}`;
  }
  if (!row) throw new ValidationError("Field could not be created");
  return toView(row);
}

async function scopedField(projectId: string, fieldId: string): Promise<FieldRow> {
  const [row] = await db
    .select()
    .from(projectFields)
    .where(and(eq(projectFields.id, fieldId), eq(projectFields.projectId, projectId)))
    .limit(1);
  if (!row) throw new NotFoundError("Field not found");
  return row;
}

/** Kind is immutable in v1: changing it would invalidate stored values. */
export async function updateField(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  fieldId: string,
  input: { label?: string; required?: boolean; options?: string[] },
): Promise<ProjectFieldView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const row = await scopedField(project.id, fieldId);
  const [updated] = await db
    .update(projectFields)
    .set({
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.required !== undefined ? { required: input.required } : {}),
      ...(input.options !== undefined ? { options: normalizeOptions(row.kind, input.options) } : {}),
      updatedAt: now(),
    })
    .where(eq(projectFields.id, row.id))
    .returning();
  if (!updated) throw new NotFoundError("Field not found");
  return toView(updated);
}

export async function archiveField(ctx: Ctx, workspaceId: string, projectKey: string, fieldId: string): Promise<ProjectFieldView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const row = await scopedField(project.id, fieldId);
  if (row.archivedAt) return toView(row);
  const [updated] = await db
    .update(projectFields)
    .set({ archivedAt: now(), updatedAt: now() })
    .where(eq(projectFields.id, row.id))
    .returning();
  if (!updated) throw new NotFoundError("Field not found");
  return toView(updated);
}

export async function restoreField(ctx: Ctx, workspaceId: string, projectKey: string, fieldId: string): Promise<ProjectFieldView> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const row = await scopedField(project.id, fieldId);
  if (!row.archivedAt) return toView(row);
  const [updated] = await db
    .update(projectFields)
    .set({ archivedAt: null, updatedAt: now() })
    .where(eq(projectFields.id, row.id))
    .returning();
  if (!updated) throw new NotFoundError("Field not found");
  return toView(updated);
}

/** Reassigns ranks so active fields appear in the given order. */
export async function reorderFields(ctx: Ctx, workspaceId: string, projectKey: string, orderedIds: string[]): Promise<ProjectFieldView[]> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const active = await activeOrdered(project.id);
  const activeIds = new Set(active.map((row) => row.id));
  if (orderedIds.length !== active.length || orderedIds.some((id) => !activeIds.has(id))) {
    throw new ValidationError("Order must list every active field exactly once", { orderedIds: "mismatch" });
  }
  await db.transaction(async (tx) => {
    let previous: string | null = null;
    for (const id of orderedIds) {
      const rank = rankBetween(previous, null);
      await tx.update(projectFields).set({ rank, updatedAt: now() }).where(eq(projectFields.id, id));
      previous = rank;
    }
  });
  return (await activeOrdered(project.id)).map(toView);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates a `{ fieldId: value }` map against the project's active fields and
 * returns the normalized entries to persist. `null`/`undefined` values unset a
 * field. Throws ValidationError keyed by field key for bad shapes,
 * unknown/archived field ids, and (with `requireAll`) missing required fields.
 */
export async function validateCustomValues(
  tx: Tx,
  workspaceId: string,
  projectId: string,
  values: Record<string, unknown> | undefined,
  opts: { requireAll: boolean },
): Promise<Map<string, unknown>> {
  const fields = await activeOrdered(projectId, tx);
  const byId = new Map(fields.map((field) => [field.id, field]));
  const normalized = new Map<string, unknown>();
  for (const [fieldId, raw] of Object.entries(values ?? {})) {
    const field = byId.get(fieldId);
    if (!field) throw new ValidationError(`Unknown field`, { [fieldId]: "unknown field" });
    if (raw === null || raw === undefined) {
      if (field.required) throw new ValidationError(`${field.label} is required`, { [field.key]: "required" });
      normalized.set(fieldId, null);
      continue;
    }
    switch (field.kind) {
      case "text": {
        if (typeof raw !== "string" || raw.length > 1000)
          throw new ValidationError(`${field.label} must be text up to 1000 characters`, { [field.key]: "invalid" });
        normalized.set(fieldId, raw);
        break;
      }
      case "number": {
        if (typeof raw !== "number" || !Number.isFinite(raw))
          throw new ValidationError(`${field.label} must be a number`, { [field.key]: "invalid" });
        normalized.set(fieldId, raw);
        break;
      }
      case "select": {
        if (typeof raw !== "string" || !(field.options ?? []).includes(raw)) {
          throw new ValidationError(`${field.label} must be one of its options`, { [field.key]: "invalid" });
        }
        normalized.set(fieldId, raw);
        break;
      }
      case "user": {
        if (typeof raw !== "string") throw new ValidationError(`${field.label} must be a user`, { [field.key]: "invalid" });
        const [member] = await tx
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, raw)))
          .limit(1);
        if (!member) throw new ValidationError(`${field.label} must be a workspace member`, { [field.key]: "invalid" });
        normalized.set(fieldId, raw);
        break;
      }
      case "date": {
        if (typeof raw !== "string" || !DATE_RE.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) {
          throw new ValidationError(`${field.label} must be a date`, { [field.key]: "invalid" });
        }
        normalized.set(fieldId, raw);
        break;
      }
      case "checkbox": {
        if (typeof raw !== "boolean") throw new ValidationError(`${field.label} must be true or false`, { [field.key]: "invalid" });
        normalized.set(fieldId, raw);
        break;
      }
    }
  }
  if (opts.requireAll) {
    for (const field of fields) {
      if (field.required && !normalized.has(field.id)) {
        throw new ValidationError(`${field.label} is required`, { [field.key]: "required" });
      }
    }
  }
  return normalized;
}

/** Writes validated custom values: null deletes the row, anything else upserts. */
export async function writeCustomValues(tx: Tx, ticketId: string, normalized: Map<string, unknown>): Promise<void> {
  for (const [fieldId, value] of normalized) {
    if (value === null) {
      await tx.delete(ticketFieldValues).where(and(eq(ticketFieldValues.ticketId, ticketId), eq(ticketFieldValues.fieldId, fieldId)));
    } else {
      await tx
        .insert(ticketFieldValues)
        .values({ ticketId, fieldId, value })
        .onConflictDoUpdate({ target: [ticketFieldValues.ticketId, ticketFieldValues.fieldId], set: { value, updatedAt: now() } });
    }
  }
}

/** Batch-reads custom values: ticketId → { fieldId: value }. Pass the
 * transaction executor when called inside one (avoids a second pool
 * connection and sees the transaction's own writes). */
export async function readCustomValues(ticketIds: string[], executor: typeof db | Tx = db): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  if (ticketIds.length === 0) return out;
  const rows = await executor
    .select({ ticketId: ticketFieldValues.ticketId, fieldId: ticketFieldValues.fieldId, value: ticketFieldValues.value })
    .from(ticketFieldValues)
    .where(inArray(ticketFieldValues.ticketId, ticketIds));
  for (const row of rows) {
    const entry = out.get(row.ticketId) ?? {};
    entry[row.fieldId] = row.value;
    out.set(row.ticketId, entry);
  }
  return out;
}
