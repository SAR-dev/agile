import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems, workSessions } from "@/db/schema/my-day";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { addPlanItemSchema, calendarDaySchema, editSessionSchema, movePlanItemSchema, planSourceTypeSchema } from "./schemas";
import { itemColumns, MAX_SESSION_SECONDS, scope, timeZoneFor, todayIn, toSessionView } from "./shared";
import { loadPlanSources, sourceKey } from "./sources";
import type { addDays } from "./time";
import type { PlanItemView, SessionView, WorkPlanStatus } from "./types";

/** A forgotten timer is stored as at most this much time; the rest is dropped and the row is flagged for editing. */
export async function ownedItem(ctx: Ctx, workspaceId: string, itemId: string) {
  scope(ctx, workspaceId);
  const [row] = await db
    .select(itemColumns)
    .from(workPlanItems)
    .where(and(eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.userId, ctx.userId), eq(workPlanItems.id, itemId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "myDay.itemNotFound" });
  return row;
}

/** Adds a source to the caller's plan for a day; adding the same source twice returns the existing item. */
export async function addItem(ctx: Ctx, workspaceId: string, input: unknown): Promise<PlanItemView> {
  scope(ctx, workspaceId);
  const parsed = addPlanItemSchema.parse(input);
  // The source must exist and be readable now, or anyone could probe ids through the plan.
  const sources = await loadPlanSources(ctx, workspaceId, [parsed]);
  const source = sources.get(sourceKey(parsed.sourceType, parsed.sourceId));
  if (!source) throw new NotFoundError({ key: "myDay.sourceNotFound" });

  const [last] = await db
    .select({ rank: workPlanItems.rank })
    .from(workPlanItems)
    .where(and(eq(workPlanItems.userId, ctx.userId), eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.day, parsed.day)))
    .orderBy(desc(workPlanItems.rank))
    .limit(1);

  const [inserted] = await db
    .insert(workPlanItems)
    .values({
      workspaceId,
      userId: ctx.userId,
      day: parsed.day,
      sourceType: parsed.sourceType,
      sourceId: parsed.sourceId,
      rank: rankBetween(last?.rank ?? null, null),
      note: parsed.note ?? null,
      hiddenFromOthers: parsed.hidden ?? false,
    })
    .onConflictDoNothing()
    .returning(itemColumns);
  const row =
    inserted ??
    (
      await db
        .select(itemColumns)
        .from(workPlanItems)
        .where(
          and(
            eq(workPlanItems.userId, ctx.userId),
            eq(workPlanItems.workspaceId, workspaceId),
            eq(workPlanItems.day, parsed.day),
            eq(workPlanItems.sourceType, parsed.sourceType),
            eq(workPlanItems.sourceId, parsed.sourceId),
          ),
        )
        .limit(1)
    )[0];
  if (!row) throw new ValidationError({ key: "myDay.addFailed" });
  return {
    id: row.id,
    day: row.day,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    source,
    status: row.status,
    note: row.note,
    hidden: row.hidden,
    rank: row.rank,
    sessions: [],
    seconds: 0,
  };
}

/** Removes one of the caller's items (its sessions go with it). */
export async function removeItem(ctx: Ctx, workspaceId: string, itemId: string): Promise<{ id: string }> {
  const item = await ownedItem(ctx, workspaceId, itemId);
  await db.delete(workPlanItems).where(eq(workPlanItems.id, item.id));
  return { id: item.id };
}

/** Moves an item between two neighbours of the same day (both null appends). */
export async function moveItem(
  ctx: Ctx,
  workspaceId: string,
  itemId: string,
  input: { afterId: string | null; beforeId: string | null },
): Promise<{ id: string; rank: string }> {
  const item = await ownedItem(ctx, workspaceId, itemId);
  const { afterId, beforeId } = movePlanItemSchema.parse(input);
  const neighbours = await db
    .select({ id: workPlanItems.id, rank: workPlanItems.rank })
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.userId, ctx.userId),
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.day, item.day),
        afterId || beforeId
          ? inArray(
              workPlanItems.id,
              [afterId, beforeId].filter((id): id is string => Boolean(id)),
            )
          : undefined,
      ),
    );
  const rankOf = (id: string | null) => (id ? (neighbours.find((row) => row.id === id)?.rank ?? null) : null);
  const rank = rankBetween(rankOf(afterId), rankOf(beforeId));
  await db.update(workPlanItems).set({ rank }).where(eq(workPlanItems.id, item.id));
  return { id: item.id, rank };
}

/** Shows or hides an item from everyone else (the owner always sees it). */
export async function setItemHidden(
  ctx: Ctx,
  workspaceId: string,
  itemId: string,
  hidden: boolean,
): Promise<{ id: string; hidden: boolean }> {
  const item = await ownedItem(ctx, workspaceId, itemId);
  await db.update(workPlanItems).set({ hiddenFromOthers: hidden }).where(eq(workPlanItems.id, item.id));
  return { id: item.id, hidden };
}

/** Sets an item's note, and its status (done/dropped are bookkeeping; a running session is "doing"). */
export async function updateItem(
  ctx: Ctx,
  workspaceId: string,
  itemId: string,
  input: { note?: string | null; status?: WorkPlanStatus },
): Promise<{ id: string; note: string | null; status: WorkPlanStatus }> {
  const item = await ownedItem(ctx, workspaceId, itemId);
  if (input.status && !["planned", "done", "dropped"].includes(input.status))
    throw new ValidationError({ key: "invalidInput" }, { status: "invalid" });
  const note = input.note === undefined ? item.note : (input.note?.slice(0, 2000) ?? null);
  const status = input.status ?? item.status;
  await db.update(workPlanItems).set({ note, status }).where(eq(workPlanItems.id, item.id));
  return { id: item.id, note, status };
}

/** Starts a timer on one of the caller's items. A running timer on that item is returned instead of a second one. */
export async function startSession(ctx: Ctx, workspaceId: string, itemId: string): Promise<SessionView> {
  const item = await ownedItem(ctx, workspaceId, itemId);
  const [running] = await db
    .select({ id: workSessions.id, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt })
    .from(workSessions)
    .where(and(eq(workSessions.planItemId, item.id), isNull(workSessions.endedAt)))
    .limit(1);
  if (running) return toSessionView(running);
  const [row] = await db
    .insert(workSessions)
    .values({ workspaceId, userId: ctx.userId, planItemId: item.id, startedAt: now() })
    .returning({ id: workSessions.id, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt });
  if (!row) throw new ValidationError({ key: "myDay.startFailed" });
  return toSessionView(row);
}

/** Starts (or resumes) work on a source: creates today's item when there is none. */
export async function startForSource(
  ctx: Ctx,
  workspaceId: string,
  input: { day: string; sourceType: string; sourceId: string; hidden?: boolean },
): Promise<{ itemId: string; session: SessionView }> {
  const sourceType = planSourceTypeSchema.parse(input.sourceType);
  const item = await addItem(ctx, workspaceId, {
    day: input.day,
    sourceType,
    sourceId: input.sourceId,
    hidden: input.hidden,
  });
  return { itemId: item.id, session: await startSession(ctx, workspaceId, item.id) };
}

/** Ends a running timer. Time beyond the 12-hour cap is dropped and the session comes back flagged. */
export async function endSession(ctx: Ctx, workspaceId: string, sessionId: string): Promise<SessionView> {
  scope(ctx, workspaceId);
  const [row] = await db
    .select({ id: workSessions.id, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt })
    .from(workSessions)
    .where(and(eq(workSessions.workspaceId, workspaceId), eq(workSessions.userId, ctx.userId), eq(workSessions.id, sessionId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "myDay.sessionNotFound" });
  if (row.endedAt) return toSessionView(row);
  const capped = new Date(Math.min(now().getTime(), row.startedAt.getTime() + MAX_SESSION_SECONDS * 1000));
  const [updated] = await db
    .update(workSessions)
    .set({ endedAt: capped })
    .where(eq(workSessions.id, row.id))
    .returning({ id: workSessions.id, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt });
  if (!updated) throw new ValidationError({ key: "myDay.endFailed" });
  return toSessionView(updated);
}

/** Corrects a session's times (a flagged forgotten timer, or a mistake). Reopening needs the item to have no other running timer. */
export async function editSession(ctx: Ctx, workspaceId: string, sessionId: string, input: unknown): Promise<SessionView> {
  scope(ctx, workspaceId);
  const parsed = editSessionSchema.parse(input);
  const [row] = await db
    .select({ id: workSessions.id, planItemId: workSessions.planItemId, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt })
    .from(workSessions)
    .where(and(eq(workSessions.workspaceId, workspaceId), eq(workSessions.userId, ctx.userId), eq(workSessions.id, sessionId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "myDay.sessionNotFound" });
  const startedAt = parsed.startedAt ?? row.startedAt;
  const endedAt = parsed.endedAt === undefined ? row.endedAt : parsed.endedAt;
  if (endedAt && endedAt <= startedAt) throw new ValidationError({ key: "invalidInput" }, { endedAt: "beforeStart" });
  try {
    const [updated] = await db
      .update(workSessions)
      .set({ startedAt, endedAt })
      .where(eq(workSessions.id, row.id))
      .returning({ id: workSessions.id, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt });
    if (!updated) throw new ValidationError({ key: "myDay.editFailed" });
    return toSessionView(updated);
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError({ key: "myDay.alreadyRunning" });
    throw error;
  }
}

/** Deletes one of the caller's sessions (its time leaves the reports). */
export async function deleteSession(ctx: Ctx, workspaceId: string, sessionId: string): Promise<{ id: string }> {
  scope(ctx, workspaceId);
  const deleted = await db
    .delete(workSessions)
    .where(and(eq(workSessions.workspaceId, workspaceId), eq(workSessions.userId, ctx.userId), eq(workSessions.id, sessionId)))
    .returning({ id: workSessions.id });
  const [row] = deleted;
  if (!row) throw new NotFoundError({ key: "myDay.sessionNotFound" });
  return { id: row.id };
}

/** The day's report: the day view plus yesterday's unfinished items ready to carry over. */

export type { addDays };

/** The caller's calendar day right now (their stored timezone). */
export async function todayFor(ctx: Ctx): Promise<string> {
  return todayIn(await timeZoneFor(ctx));
}

/**
 * The running session on a source for the caller, if any (today's item only):
 * what the Start/End button in an issue or page header reads.
 */
export async function runningForSource(
  ctx: Ctx,
  workspaceId: string,
  input: { day: string; sourceType: string; sourceId: string },
): Promise<{ itemId: string; session: SessionView } | null> {
  scope(ctx, workspaceId);
  const sourceType = planSourceTypeSchema.parse(input.sourceType);
  const [item] = await db
    .select({ id: workPlanItems.id })
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, ctx.userId),
        eq(workPlanItems.day, calendarDaySchema.parse(input.day)),
        eq(workPlanItems.sourceType, sourceType),
        eq(workPlanItems.sourceId, input.sourceId),
      ),
    )
    .limit(1);
  if (!item) return null;
  const [running] = await db
    .select({ id: workSessions.id, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt })
    .from(workSessions)
    .where(and(eq(workSessions.planItemId, item.id), isNull(workSessions.endedAt)))
    .limit(1);
  return running ? { itemId: item.id, session: toSessionView(running) } : null;
}

/** Copies yesterday's unfinished items into a day; unreadable sources are skipped, duplicates are no-ops. */
export async function carryOver(
  ctx: Ctx,
  workspaceId: string,
  input: { fromDay: string; toDay: string },
): Promise<{ moved: number; skipped: number }> {
  scope(ctx, workspaceId);
  const fromDay = calendarDaySchema.parse(input.fromDay);
  const toDay = calendarDaySchema.parse(input.toDay);
  const rows = await db
    .select({
      sourceType: workPlanItems.sourceType,
      sourceId: workPlanItems.sourceId,
      note: workPlanItems.note,
      hidden: workPlanItems.hiddenFromOthers,
    })
    .from(workPlanItems)
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, ctx.userId),
        eq(workPlanItems.day, fromDay),
        eq(workPlanItems.status, "planned"),
      ),
    )
    .orderBy(asc(workPlanItems.rank));
  let moved = 0;
  let skipped = 0;
  for (const row of rows) {
    try {
      await addItem(ctx, workspaceId, {
        day: toDay,
        sourceType: row.sourceType,
        sourceId: row.sourceId,
        note: row.note ?? undefined,
        hidden: row.hidden,
      });
      moved += 1;
    } catch {
      // The source was deleted or is no longer readable: leave it behind.
      skipped += 1;
    }
  }
  return { moved, skipped };
}
