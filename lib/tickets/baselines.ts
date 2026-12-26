import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { baselines as B, type BaselineItem } from "@/db/schema/projects";
import { tickets as I } from "@/db/schema/tickets";
import { one } from "@/lib/db/one";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type Ctx, isOwnerIn } from "@/lib/permissions/can";
import { projectByKey } from "./lookup";
import { parseTicketSort } from "./pagination";
import { countTickets, listTicketsPage } from "./read-model";
import type { TicketFilters, TicketSummary } from "./types";

/**
 * Baselines (D4): named snapshots of a filtered ticket set. Creating re-runs
 * the caller's filters and stores the matching tickets' display fields;
 * diffing re-runs the stored filters and compares by ticket id, so "what
 * changed in scope since Monday" is exact rather than estimated.
 */
export const BASELINE_ITEM_CAP = 1000;

export type BaselineView = {
  id: string;
  name: string;
  projectKey: string;
  itemCount: number;
  createdAt: string;
  mine: boolean;
};

export type BaselineFieldChange = { field: string; from: string; to: string };
export type BaselineDiffEntry = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  changes: BaselineFieldChange[];
  /** Removed entries only: the ticket was deleted (true) or simply left the filter scope (false). */
  gone?: boolean;
};
export type BaselineDiff = {
  baseline: BaselineView;
  added: BaselineDiffEntry[];
  removed: BaselineDiffEntry[];
  changed: BaselineDiffEntry[];
  currentCount: number;
  truncated: boolean;
};

type BaselineRow = typeof B.$inferSelect;

function toView(row: BaselineRow, ctx: Ctx): BaselineView {
  return {
    id: row.id,
    name: row.name,
    projectKey: "",
    itemCount: (row.items ?? []).length,
    createdAt: row.createdAt.toISOString(),
    mine: row.createdBy === ctx.userId,
  };
}

function toItem(ticket: TicketSummary): BaselineItem {
  return {
    id: ticket.id,
    key: ticket.key,
    projectKey: ticket.projectKey,
    number: ticket.number,
    title: ticket.title,
    status: ticket.status,
    statusName: ticket.statusName,
    priority: ticket.priority,
    assigneeId: ticket.assignee?.id ?? null,
    assigneeName: ticket.assignee?.name ?? null,
    sprintId: ticket.sprintId,
    sprintName: ticket.sprintName,
    points: ticket.points,
  };
}

/** Pages through a filter to the cap; `truncated` says more matched than were collected. */
async function collectItems(ctx: Ctx, workspaceId: string, projectKey: string, filters: TicketFilters) {
  const items: BaselineItem[] = [];
  let cursor: string | undefined;
  let truncated = false;
  for (;;) {
    const page = await listTicketsPage(ctx, workspaceId, projectKey, { ...filters, limit: 100, cursor });
    for (const ticket of page.items) {
      if (items.length >= BASELINE_ITEM_CAP) {
        truncated = true;
        break;
      }
      items.push(toItem(ticket));
    }
    if (truncated || !page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return { items, truncated };
}

async function baselineScoped(ctx: Ctx, workspaceId: string, projectKey: string, id: string) {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  const row = await one(
    db
      .select()
      .from(B)
      .where(and(eq(B.id, id), eq(B.projectId, project.id), eq(B.workspaceId, workspaceId)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Baseline not found");
  return { project, row };
}

export async function createBaseline(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  name: string,
  filters: TicketFilters,
): Promise<BaselineView> {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80) throw new ValidationError("Baseline name must be 1–80 characters", { name: "invalid" });
  const clash = await one(
    db
      .select({ id: B.id })
      .from(B)
      .where(and(eq(B.projectId, project.id), eq(B.name, trimmed)))
      .limit(1),
  );
  if (clash) throw new ValidationError("A baseline with this name already exists in the project", { name: "taken" });
  const total = await countTickets(ctx, workspaceId, projectKey, filters);
  if (total > BASELINE_ITEM_CAP) {
    throw new ValidationError(`This filter matches ${total} tickets — narrow it below ${BASELINE_ITEM_CAP} to snapshot it`, {
      name: "invalid",
    });
  }
  const { items } = await collectItems(ctx, workspaceId, projectKey, filters);
  const storedFilters: Record<string, unknown> = JSON.parse(JSON.stringify(filters)) as Record<string, unknown>;
  delete storedFilters.cursor;
  delete storedFilters.limit;
  const [row] = await db
    .insert(B)
    .values({ workspaceId, projectId: project.id, name: trimmed, filters: storedFilters, items, createdBy: ctx.userId })
    .onConflictDoNothing({ target: [B.projectId, B.name] })
    .returning();
  if (!row) throw new ValidationError("A baseline with this name already exists in the project", { name: "taken" });
  return { ...toView(row, ctx), projectKey };
}

export async function listBaselines(ctx: Ctx, workspaceId: string, projectKey: string): Promise<BaselineView[]> {
  const project = await projectByKey(ctx, workspaceId, projectKey, "ticket:view");
  // Count in SQL: loading every row's full items jsonb just to count it
  // grows linearly with snapshot size for a one-integer answer.
  const rows = await db
    .select({
      id: B.id,
      name: B.name,
      createdAt: B.createdAt,
      createdBy: B.createdBy,
      itemCount: sql<number>`jsonb_array_length(coalesce(${B.items}, '[]'::jsonb))`,
    })
    .from(B)
    .where(and(eq(B.projectId, project.id), eq(B.workspaceId, workspaceId)))
    .orderBy(desc(B.createdAt));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    projectKey,
    itemCount: row.itemCount,
    createdAt: row.createdAt.toISOString(),
    mine: row.createdBy === ctx.userId,
  }));
}

/** Deletes a baseline; only its creator or a workspace owner may. */
export async function deleteBaseline(ctx: Ctx, workspaceId: string, projectKey: string, id: string): Promise<{ id: string }> {
  const { row } = await baselineScoped(ctx, workspaceId, projectKey, id);
  if (row.createdBy !== ctx.userId && !isOwnerIn(ctx, workspaceId)) throw new ForbiddenError("Forbidden");
  await db.delete(B).where(eq(B.id, row.id));
  return { id: row.id };
}

function displayPoint(points: number | null): string {
  return points === null ? "—" : String(points);
}

function fieldChanges(before: BaselineItem, after: BaselineItem): BaselineFieldChange[] {
  const changes: BaselineFieldChange[] = [];
  const compare = (field: string, from: string, to: string) => {
    if (from !== to) changes.push({ field, from, to });
  };
  compare("title", before.title, after.title);
  compare("status", before.statusName, after.statusName);
  compare("priority", before.priority, after.priority);
  compare("assigneeId", before.assigneeName ?? "—", after.assigneeName ?? "—");
  compare("sprintId", before.sprintName ?? "—", after.sprintName ?? "—");
  compare("estimate", displayPoint(before.points), displayPoint(after.points));
  return changes;
}

/** Re-runs the baseline's stored filters now and diffs the result against the snapshot. */
export async function diffBaseline(ctx: Ctx, workspaceId: string, projectKey: string, id: string): Promise<BaselineDiff> {
  const { row } = await baselineScoped(ctx, workspaceId, projectKey, id);
  const stored = (row.filters ?? {}) as TicketFilters;
  const filters: TicketFilters = { ...stored, sort: parseTicketSort(stored.sort), cursor: undefined, limit: undefined };
  const { items: current, truncated } = await collectItems(ctx, workspaceId, projectKey, filters);
  const beforeById = new Map((row.items ?? []).map((item) => [item.id, item]));
  const currentById = new Map(current.map((item) => [item.id, item]));

  const added: BaselineDiffEntry[] = current
    .filter((item) => !beforeById.has(item.id))
    .map((item) => ({ id: item.id, projectKey: item.projectKey, number: item.number, title: item.title, changes: [] }));

  const removedItems = (row.items ?? []).filter((item) => !currentById.has(item.id));
  const removedIds = removedItems.map((item) => item.id);
  const existing = removedIds.length
    ? await db
        .select({ id: I.id })
        .from(I)
        .where(and(inArray(I.id, removedIds), isNull(I.deletedAt)))
    : [];
  const existingIds = new Set(existing.map((entry) => entry.id));

  const removed: BaselineDiffEntry[] = removedItems.map((item) => ({
    id: item.id,
    projectKey: item.projectKey,
    number: item.number,
    title: item.title,
    changes: [],
    gone: !existingIds.has(item.id),
  }));

  const changed: BaselineDiffEntry[] = [];
  for (const item of current) {
    const before = beforeById.get(item.id);
    if (!before) continue;
    const changes = fieldChanges(before, item);
    if (changes.length > 0) {
      changed.push({ id: item.id, projectKey: item.projectKey, number: item.number, title: item.title, changes });
    }
  }

  return {
    baseline: { ...toView(row, ctx), projectKey },
    added,
    removed,
    changed,
    currentCount: current.length,
    truncated,
  };
}
