import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketChecklistItems as CI, ticketEvents, tickets } from "@/db/schema/tickets";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { ticketByKey } from "./lookup";
import type { ChecklistItemView, Tx } from "./types";

/** Cap so one ticket cannot grow an unbounded checklist (mirrors the create-input limit). */
export const CHECKLIST_LIMIT = 100;
export const CHECKLIST_LABEL_MAX = 500;

type ItemRow = typeof CI.$inferSelect;

function toView(row: ItemRow): ChecklistItemView {
  return { id: row.id, label: row.label, done: row.done };
}

function normalizeLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed.length === 0 || trimmed.length > CHECKLIST_LABEL_MAX) {
    throw new ValidationError("Checklist label must be 1–500 characters", { label: "invalid" });
  }
  return trimmed;
}

/** Serializes checklist mutations per ticket so cap checks and rank moves read a stable snapshot. */
async function lockTicket(tx: Tx, ticketId: string): Promise<void> {
  await tx.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, ticketId)).for("update").limit(1);
}

async function orderedItems(tx: Tx, ticketId: string): Promise<ItemRow[]> {
  return tx.select().from(CI).where(eq(CI.ticketId, ticketId)).orderBy(asc(CI.rank), asc(CI.createdAt), asc(CI.id));
}

async function itemForTicket(tx: Tx, ticketId: string, itemId: string): Promise<ItemRow> {
  const [row] = await tx
    .select()
    .from(CI)
    .where(and(eq(CI.id, itemId), eq(CI.ticketId, ticketId)))
    .limit(1);
  if (!row) throw new NotFoundError("Checklist item not found");
  return row;
}

async function recordChecklistEvent(
  tx: Tx,
  ticketId: string,
  actorId: string,
  action: "added" | "removed" | "updated" | "toggled" | "moved",
  item: { id: string; label: string; done: boolean },
) {
  await tx.insert(ticketEvents).values({
    ticketId,
    actorId,
    type: "checklist_changed",
    payload: { itemId: item.id, label: item.label, done: item.done, action },
  });
}

/** Checklist items in display order; viewers need ticket:view (the detail read path carries them too). */
export async function listChecklist(ctx: Ctx, workspaceId: string, key: string): Promise<ChecklistItemView[]> {
  const { ticket } = await ticketByKey(ctx, workspaceId, key, "ticket:view");
  const rows = await db.select().from(CI).where(eq(CI.ticketId, ticket.id)).orderBy(asc(CI.rank), asc(CI.createdAt), asc(CI.id));
  return rows.map(toView);
}

/** Appends an item at the end of the checklist and returns the fresh ordered list. */
export async function addChecklistItem(ctx: Ctx, workspaceId: string, key: string, label: string): Promise<ChecklistItemView[]> {
  const text = normalizeLabel(label);
  const { ticket } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  return db.transaction(async (tx) => {
    await lockTicket(tx, ticket.id);
    const existing = await orderedItems(tx, ticket.id);
    if (existing.length >= CHECKLIST_LIMIT) {
      throw new ValidationError("This ticket already has the maximum number of checklist items", { label: "invalid" });
    }
    const rank = rankBetween(existing.at(-1)?.rank ?? null, null);
    const [created] = await tx.insert(CI).values({ ticketId: ticket.id, label: text, rank }).returning();
    if (!created) throw new NotFoundError("Checklist item could not be created");
    await recordChecklistEvent(tx, ticket.id, ctx.userId, "added", created);
    return (await orderedItems(tx, ticket.id)).map(toView);
  });
}

/** Renames an item; a no-op rename writes no event. Returns the fresh ordered list. */
export async function renameChecklistItem(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  itemId: string,
  label: string,
): Promise<ChecklistItemView[]> {
  const text = normalizeLabel(label);
  const { ticket } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  return db.transaction(async (tx) => {
    const item = await itemForTicket(tx, ticket.id, itemId);
    if (item.label !== text) {
      const [updated] = await tx.update(CI).set({ label: text }).where(eq(CI.id, item.id)).returning();
      if (updated) await recordChecklistEvent(tx, ticket.id, ctx.userId, "updated", updated);
    }
    return (await orderedItems(tx, ticket.id)).map(toView);
  });
}

/** Marks an item done/not-done; a no-op toggle writes no event. Returns the fresh ordered list. */
export async function setChecklistItemDone(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  itemId: string,
  done: boolean,
): Promise<ChecklistItemView[]> {
  const { ticket } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  return db.transaction(async (tx) => {
    const item = await itemForTicket(tx, ticket.id, itemId);
    if (item.done !== done) {
      const [updated] = await tx.update(CI).set({ done }).where(eq(CI.id, item.id)).returning();
      if (updated) await recordChecklistEvent(tx, ticket.id, ctx.userId, "toggled", updated);
    }
    return (await orderedItems(tx, ticket.id)).map(toView);
  });
}

/** Hard-deletes an item (its label survives in the activity event). Returns the fresh ordered list. */
export async function removeChecklistItem(ctx: Ctx, workspaceId: string, key: string, itemId: string): Promise<ChecklistItemView[]> {
  const { ticket } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  return db.transaction(async (tx) => {
    const item = await itemForTicket(tx, ticket.id, itemId);
    await tx.delete(CI).where(eq(CI.id, item.id));
    await recordChecklistEvent(tx, ticket.id, ctx.userId, "removed", item);
    return (await orderedItems(tx, ticket.id)).map(toView);
  });
}

/**
 * Moves an item one step up/down by recomputing its fractional rank between
 * its new neighbours. Moving past either end is a no-op with no event.
 */
export async function moveChecklistItem(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  itemId: string,
  direction: "up" | "down",
): Promise<ChecklistItemView[]> {
  const { ticket } = await ticketByKey(ctx, workspaceId, key, "ticket:edit");
  return db.transaction(async (tx) => {
    await lockTicket(tx, ticket.id);
    const items = await orderedItems(tx, ticket.id);
    const index = items.findIndex((item) => item.id === itemId);
    if (index === -1) throw new NotFoundError("Checklist item not found");
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= items.length) return items.map(toView);
    const moving = items[index];
    if (!moving) return items.map(toView);
    const without = items.filter((item) => item.id !== itemId);
    const before = without[target - 1] ?? null;
    const after = without[target] ?? null;
    const rank = rankBetween(before?.rank ?? null, after?.rank ?? null);
    const [updated] = await tx.update(CI).set({ rank }).where(eq(CI.id, moving.id)).returning();
    if (updated) await recordChecklistEvent(tx, ticket.id, ctx.userId, "moved", updated);
    return (await orderedItems(tx, ticket.id)).map(toView);
  });
}
