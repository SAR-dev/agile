import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems, workSessions } from "@/db/schema/day-plan";
import { meetingAttendees, meetings } from "@/db/schema/meetings";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { addPlanItemSchema, calendarDaySchema, editSessionSchema, movePlanItemSchema, planSourceTypeSchema } from "./schemas";
import { effectiveEnd, itemColumns, MAX_SESSION_SECONDS, scope, timeZoneFor, todayIn, toSessionView } from "./shared";
import { loadPlanSources, sourceKey } from "./sources";
import { roundSpan } from "./time";
import type { BlockerPatch, PlanItemView, PlannedPatch, SessionView, WorkPlanSourceType, WorkPlanStatus } from "./types";

/** Clock skew allowed when a hand-edited time is compared with now. */
const FUTURE_TOLERANCE_MS = 60_000;

const sessionColumns = { id: workSessions.id, startedAt: workSessions.startedAt, endedAt: workSessions.endedAt };

async function runningOnItem(itemId: string) {
  const [row] = await db
    .select(sessionColumns)
    .from(workSessions)
    .where(and(eq(workSessions.planItemId, itemId), isNull(workSessions.endedAt)))
    .limit(1);
  return row;
}

/** The caller's running session on a source, whichever day's item it belongs to. */
async function runningOnSource(ctx: Ctx, workspaceId: string, sourceType: WorkPlanSourceType, sourceId: string) {
  const [row] = await db
    .select({ ...sessionColumns, itemId: workSessions.planItemId })
    .from(workSessions)
    .innerJoin(workPlanItems, eq(workPlanItems.id, workSessions.planItemId))
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, ctx.userId),
        eq(workPlanItems.sourceType, sourceType),
        eq(workPlanItems.sourceId, sourceId),
        isNull(workSessions.endedAt),
      ),
    )
    .orderBy(desc(workSessions.startedAt))
    .limit(1);
  return row;
}

export async function ownedItem(ctx: Ctx, workspaceId: string, itemId: string) {
  scope(ctx, workspaceId);
  const [row] = await db
    .select(itemColumns)
    .from(workPlanItems)
    .where(and(eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.userId, ctx.userId), eq(workPlanItems.id, itemId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "dayPlan.itemNotFound" });
  return row;
}

/** The rank that puts a new item last on the caller's day. */
async function nextRank(ctx: Ctx, workspaceId: string, day: string): Promise<string> {
  const [last] = await db
    .select({ rank: workPlanItems.rank })
    .from(workPlanItems)
    .where(and(eq(workPlanItems.userId, ctx.userId), eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.day, day)))
    .orderBy(desc(workPlanItems.rank))
    .limit(1);
  return rankBetween(last?.rank ?? null, null);
}

/** Adds a source to the caller's plan for a day; adding the same source twice returns the existing item. */
export async function addItem(ctx: Ctx, workspaceId: string, input: unknown): Promise<PlanItemView> {
  scope(ctx, workspaceId);
  const parsed = addPlanItemSchema.parse(input);
  // The source must exist and be readable now, or anyone could probe ids through the plan.
  const sources = await loadPlanSources(ctx, workspaceId, [parsed]);
  const source = sources.get(sourceKey(parsed.sourceType, parsed.sourceId));
  if (!source) throw new NotFoundError({ key: "dayPlan.sourceNotFound" });

  const [inserted] = await db
    .insert(workPlanItems)
    .values({
      workspaceId,
      userId: ctx.userId,
      day: parsed.day,
      sourceType: parsed.sourceType,
      sourceId: parsed.sourceId,
      rank: await nextRank(ctx, workspaceId, parsed.day),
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
  if (!row) throw new ValidationError({ key: "dayPlan.addFailed" });
  // Asking to hide an item that is already planned must hide it; adding never un-hides.
  if (parsed.hidden && !row.hidden) {
    await db.update(workPlanItems).set({ hiddenFromOthers: true }).where(eq(workPlanItems.id, row.id));
    row.hidden = true;
  }
  return {
    id: row.id,
    day: row.day,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    source,
    status: row.status,
    note: row.note,
    plannedStartsAt: row.plannedStartAt?.toISOString() ?? null,
    plannedEndedAt: row.plannedEndAt?.toISOString() ?? null,
    plainText: row.plainText,
    blocked: row.blocked,
    blockerReason: row.blockedReason,
    hidden: row.hidden,
    rank: row.rank,
    sessions: [],
    carried: false,
    rolledOver: false,
  };
}

/** Adds a plain-text item ("support rotation") to the caller's day. Each text item is its own row, so adding the same words twice plans them twice. */
export async function addTextItem(
  ctx: Ctx,
  workspaceId: string,
  input: { day: string; text: string; hidden?: boolean },
): Promise<PlanItemView> {
  scope(ctx, workspaceId);
  const day = calendarDaySchema.parse(input.day);
  const plainText = input.text.trim();
  if (plainText.length < 1 || plainText.length > 200) throw new ValidationError({ key: "invalidInput" }, { text: "invalidText" });

  const sourceId = randomUUID();
  const [row] = await db
    .insert(workPlanItems)
    .values({
      workspaceId,
      userId: ctx.userId,
      day,
      sourceType: "text",
      sourceId,
      rank: await nextRank(ctx, workspaceId, day),
      planText: plainText,
      hiddenFromOthers: input.hidden ?? false,
    })
    .returning(itemColumns);
  if (!row) throw new ValidationError({ key: "dayPlan.addFailed" });
  return {
    id: row.id,
    day: row.day,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    source: { id: sourceId, target: plainText, href: "" },
    status: row.status,
    note: row.note,
    plannedStartsAt: null,
    plannedEndedAt: null,
    plainText,
    blocked: row.blocked,
    blockerReason: row.blockedReason,
    hidden: row.hidden,
    rank: row.rank,
    sessions: [],
    carried: false,
    rolledOver: false,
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
  let after = rankOf(afterId);
  if (!afterId && !beforeId) {
    // Append: after the day's last other item (the query above read them all).
    after =
      neighbours
        .filter((row) => row.id !== item.id)
        .map((row) => row.rank)
        .sort()
        .at(-1) ?? null;
  }
  const rank = rankBetween(after, rankOf(beforeId));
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

/**
 * Sets an item's note, its status (done/dropped are bookkeeping; a running
 * session is "doing"), and/or its planned time. A planned patch sends only
 * the fields it changes; the resulting pair must be both set or both clear,
 * snapped outward to half hours on the owner's clock.
 */
export async function updateItem(
  ctx: Ctx,
  workspaceId: string,
  itemId: string,
  input: { note?: string | null; status?: WorkPlanStatus } & PlannedPatch & BlockerPatch,
): Promise<{
  id: string;
  note: string | null;
  status: WorkPlanStatus;
  plannedStartsAt: string | null;
  plannedEndedAt: string | null;
  blocked: boolean;
  blockerReason: string | null;
}> {
  const item = await ownedItem(ctx, workspaceId, itemId);
  if (input.status && !["planned", "done", "dropped"].includes(input.status))
    throw new ValidationError({ key: "invalidInput" }, { status: "invalid" });
  const note = input.note === undefined ? item.note : (input.note?.slice(0, 2000) ?? null);
  const status = input.status ?? item.status;
  let plannedStartAt = item.plannedStartAt;
  let plannedEndAt = item.plannedEndAt;
  if (input.plannedStartsAt !== undefined || input.plannedEndedAt !== undefined) {
    plannedStartAt = input.plannedStartsAt === undefined ? item.plannedStartAt : input.plannedStartsAt;
    plannedEndAt = input.plannedEndedAt === undefined ? item.plannedEndAt : input.plannedEndedAt;
    if ((plannedStartAt === null) !== (plannedEndAt === null))
      throw new ValidationError({ key: "invalidInput" }, { plannedEndedAt: "plannedPair" });
    if (plannedStartAt && plannedEndAt) {
      if (Number.isNaN(plannedStartAt.getTime()) || Number.isNaN(plannedEndAt.getTime()) || plannedEndAt <= plannedStartAt)
        throw new ValidationError({ key: "invalidInput" }, { plannedEndedAt: "beforeStart" });
      const span = roundSpan(plannedStartAt, plannedEndAt, await timeZoneFor(ctx));
      plannedStartAt = span.start;
      plannedEndAt = span.end;
    }
  }
  // A blocker is team-visible coordination (unlike the private note): setting
  // it needs a short reason, clearing it drops the reason.
  let blocked = item.blocked;
  let blockedReason = item.blockedReason;
  if (input.blocked !== undefined || input.blockerReason !== undefined) {
    blocked = input.blocked ?? item.blocked;
    if (!blocked) {
      blockedReason = null;
    } else {
      const raw = input.blockerReason === undefined ? item.blockedReason : input.blockerReason;
      const reason = raw?.trim() ?? "";
      if (reason.length < 1 || reason.length > 200) throw new ValidationError({ key: "invalidInput" }, { blockerReason: "blockerReason" });
      blockedReason = reason;
    }
  }
  await db
    .update(workPlanItems)
    .set({ note, status, plannedStartAt, plannedEndAt, blocked, blockedReason })
    .where(eq(workPlanItems.id, item.id));
  return {
    id: item.id,
    note,
    status,
    plannedStartsAt: plannedStartAt?.toISOString() ?? null,
    plannedEndedAt: plannedEndAt?.toISOString() ?? null,
    blocked,
    blockerReason: blockedReason,
  };
}

/** Starts a timer on one of the caller's items. A running timer on that item is returned instead of a second one. */
export async function startSession(ctx: Ctx, workspaceId: string, itemId: string): Promise<SessionView> {
  const item = await ownedItem(ctx, workspaceId, itemId);
  const running = await runningOnItem(item.id);
  if (running) return toSessionView(running, await timeZoneFor(ctx));
  const [row] = await db
    .insert(workSessions)
    .values({ workspaceId, userId: ctx.userId, planItemId: item.id, startedAt: now() })
    // Two clicks (or two tabs) at once: the running-per-item index keeps one.
    .onConflictDoNothing()
    .returning(sessionColumns);
  const session = row ?? (await runningOnItem(item.id));
  if (!session) throw new ValidationError({ key: "dayPlan.startFailed" });
  return toSessionView(session, await timeZoneFor(ctx));
}

/** Starts work on a source: keeps a timer already running on it (from any day), else creates the day's item when needed. */
export async function startForSource(
  ctx: Ctx,
  workspaceId: string,
  input: { day: string; sourceType: string; sourceId: string; hidden?: boolean },
): Promise<{ itemId: string; session: SessionView }> {
  scope(ctx, workspaceId);
  const sourceType = planSourceTypeSchema.parse(input.sourceType);
  const running = await runningOnSource(ctx, workspaceId, sourceType, input.sourceId);
  if (running) {
    if (input.hidden) await setItemHidden(ctx, workspaceId, running.itemId, true);
    return { itemId: running.itemId, session: toSessionView(running, await timeZoneFor(ctx)) };
  }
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
    .select(sessionColumns)
    .from(workSessions)
    .where(and(eq(workSessions.workspaceId, workspaceId), eq(workSessions.userId, ctx.userId), eq(workSessions.id, sessionId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "dayPlan.sessionNotFound" });
  if (row.endedAt) return toSessionView(row, await timeZoneFor(ctx));
  const [updated] = await db
    .update(workSessions)
    .set({ endedAt: effectiveEnd(row.startedAt, null) })
    .where(eq(workSessions.id, row.id))
    .returning(sessionColumns);
  if (!updated) throw new ValidationError({ key: "dayPlan.endFailed" });
  return toSessionView(updated, await timeZoneFor(ctx));
}

/** Corrects a session's times (a flagged forgotten timer, or a mistake). Reopening needs the item to have no other running timer. */
export async function editSession(ctx: Ctx, workspaceId: string, sessionId: string, input: unknown): Promise<SessionView> {
  scope(ctx, workspaceId);
  const parsed = editSessionSchema.parse(input);
  const [row] = await db
    .select(sessionColumns)
    .from(workSessions)
    .where(and(eq(workSessions.workspaceId, workspaceId), eq(workSessions.userId, ctx.userId), eq(workSessions.id, sessionId)))
    .limit(1);
  if (!row) throw new NotFoundError({ key: "dayPlan.sessionNotFound" });
  const startedAt = parsed.startedAt ?? row.startedAt;
  const endedAt = parsed.endedAt === undefined ? row.endedAt : parsed.endedAt;
  if (endedAt && endedAt <= startedAt) throw new ValidationError({ key: "invalidInput" }, { endedAt: "beforeStart" });
  const latest = now().getTime() + FUTURE_TOLERANCE_MS;
  if (startedAt.getTime() > latest || (endedAt && endedAt.getTime() > latest)) throw new ValidationError({ key: "dayPlan.futureTime" });
  if (endedAt && endedAt.getTime() - startedAt.getTime() > MAX_SESSION_SECONDS * 1000) {
    throw new ValidationError({ key: "dayPlan.tooLong" });
  }
  try {
    const [updated] = await db
      .update(workSessions)
      .set({ startedAt, endedAt })
      .where(eq(workSessions.id, row.id))
      .returning(sessionColumns);
    if (!updated) throw new ValidationError({ key: "dayPlan.editFailed" });
    return toSessionView(updated, await timeZoneFor(ctx));
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError({ key: "dayPlan.alreadyRunning" });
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
  if (!row) throw new NotFoundError({ key: "dayPlan.sessionNotFound" });
  return { id: row.id };
}

/** The caller's calendar day right now (their stored timezone). */
export async function todayFor(ctx: Ctx): Promise<string> {
  return todayIn(await timeZoneFor(ctx));
}

/** The caller's running session on a source, if any: what the Start/End entry of an ticket or page reads. */
export async function runningForSource(
  ctx: Ctx,
  workspaceId: string,
  input: { sourceType: string; sourceId: string },
): Promise<{ itemId: string; session: SessionView } | null> {
  scope(ctx, workspaceId);
  const running = await runningOnSource(ctx, workspaceId, planSourceTypeSchema.parse(input.sourceType), input.sourceId);
  return running ? { itemId: running.itemId, session: toSessionView(running, await timeZoneFor(ctx)) } : null;
}

/**
 * Hides one of the caller's invited meetings from others, or shows it again.
 * Meetings are derived, so hiding creates the row that carries the flag; the
 * flag belongs to the meeting, whichever day it was set from.
 */
export async function setMeetingHidden(
  ctx: Ctx,
  workspaceId: string,
  input: { meetingId: string; day: string; hidden: boolean },
): Promise<{ id: string; hidden: boolean }> {
  scope(ctx, workspaceId);
  const [invited] = await db
    .select({ id: meetings.id })
    .from(meetings)
    .innerJoin(meetingAttendees, eq(meetingAttendees.meetingId, meetings.id))
    .where(and(eq(meetings.workspaceId, workspaceId), eq(meetings.id, input.meetingId), eq(meetingAttendees.userId, ctx.userId)))
    .limit(1);
  if (!invited) throw new NotFoundError({ key: "dayPlan.sourceNotFound" });
  if (input.hidden) await addItem(ctx, workspaceId, { day: input.day, sourceType: "meeting", sourceId: invited.id, hidden: true });
  await db
    .update(workPlanItems)
    .set({ hiddenFromOthers: input.hidden })
    .where(
      and(
        eq(workPlanItems.workspaceId, workspaceId),
        eq(workPlanItems.userId, ctx.userId),
        eq(workPlanItems.sourceType, "meeting"),
        eq(workPlanItems.sourceId, invited.id),
      ),
    );
  return { id: invited.id, hidden: input.hidden };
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
      plainText: workPlanItems.planText,
      blocked: workPlanItems.blocked,
      blockedReason: workPlanItems.blockedReason,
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
  // What the target day already holds is left as it is, so a blocker cleared there never comes back.
  const existing = await db
    .select({ sourceType: workPlanItems.sourceType, sourceId: workPlanItems.sourceId })
    .from(workPlanItems)
    .where(and(eq(workPlanItems.workspaceId, workspaceId), eq(workPlanItems.userId, ctx.userId), eq(workPlanItems.day, toDay)));
  const present = new Set(existing.map((row) => sourceKey(row.sourceType, row.sourceId)));
  let moved = 0;
  let skipped = 0;
  for (const row of rows) {
    // Meetings come from the invite, not from yesterday's plan.
    if (row.sourceType === "meeting") continue;
    if (present.has(sourceKey(row.sourceType, row.sourceId))) {
      moved += 1;
      continue;
    }
    try {
      if (row.sourceType === "text") {
        // A text item is its own source: copy the words, keeping the id so it is offered only once.
        await db
          .insert(workPlanItems)
          .values({
            workspaceId,
            userId: ctx.userId,
            day: toDay,
            sourceType: "text",
            sourceId: row.sourceId,
            planText: row.plainText,
            rank: await nextRank(ctx, workspaceId, toDay),
            note: row.note,
            hiddenFromOthers: row.hidden,
          })
          .onConflictDoNothing();
      } else {
        await addItem(ctx, workspaceId, {
          day: toDay,
          sourceType: row.sourceType,
          sourceId: row.sourceId,
          note: row.note ?? undefined,
          hidden: row.hidden,
        });
      }
      moved += 1;
    } catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      // The source was deleted or is no longer readable: leave it behind.
      skipped += 1;
    }
  }
  // Unfinished work is usually still blocked: the flag and its reason travel with it.
  for (const row of rows) {
    if (!row.blocked || row.sourceType === "meeting" || present.has(sourceKey(row.sourceType, row.sourceId))) continue;
    await db
      .update(workPlanItems)
      .set({ blocked: true, blockedReason: row.blockedReason })
      .where(
        and(
          eq(workPlanItems.workspaceId, workspaceId),
          eq(workPlanItems.userId, ctx.userId),
          eq(workPlanItems.day, toDay),
          eq(workPlanItems.sourceType, row.sourceType),
          eq(workPlanItems.sourceId, row.sourceId),
        ),
      );
  }
  return { moved, skipped };
}
