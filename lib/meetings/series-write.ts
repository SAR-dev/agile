/** Writes of repeating meetings: generating a series and "this and following" changes. */
import { and, asc, eq, gte, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetingAttendees, meetingRecurrences, meetingReminders, meetings } from "@/db/schema/meetings";
import { zonedParts } from "@/lib/calendar/zoned";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import type { MeetingRow } from "./access";
import { assertPlaceBookable, assertSeriesFree, planSchedule, type SchedulePlan } from "./booking";
import { addDays, MAX_OCCURRENCES, occurrenceDates, type RecurrenceFrequency, stepDate, stepsBetween, zonedInstant } from "./recurrence";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Rule = { frequency: RecurrenceFrequency; until?: string; count?: number };

export async function loadRecurrence(id: string): Promise<{ frequency: RecurrenceFrequency; timeZone: string } | null> {
  const [row] = await db
    .select({ frequency: meetingRecurrences.frequency, timeZone: meetingRecurrences.timeZone })
    .from(meetingRecurrences)
    .where(eq(meetingRecurrences.id, id))
    .limit(1);
  return row ? { frequency: row.frequency as RecurrenceFrequency, timeZone: row.timeZone } : null;
}

/** Day and start of every occurrence; a timed one keeps the first's wall-clock time in `timeZone`. */
export function planOccurrences(rule: Rule, firstDate: string, startsAt: Date | null, timeZone: string) {
  const dates = occurrenceDates(firstDate, rule);
  if (dates.length === 0) throw new ValidationError({ key: "meetings.seriesEndsBeforeStart" }, { repeat: "invalid" });
  if (dates.length > MAX_OCCURRENCES) {
    throw new ValidationError({ key: "meetings.seriesTooLong", values: { max: MAX_OCCURRENCES } }, { repeat: "too_big" });
  }
  const minute = startsAt ? zonedParts(startsAt, timeZone).minute : null;
  return dates.map((date, index) => ({
    date,
    // The first occurrence keeps the exact instant the caller chose.
    startsAt: minute === null ? null : index === 0 ? startsAt : zonedInstant(date, minute, timeZone),
  }));
}

export async function insertRecurrence(tx: Tx, workspaceId: string, rule: Rule, timeZone: string): Promise<string> {
  const [row] = await tx
    .insert(meetingRecurrences)
    .values({
      workspaceId,
      frequency: rule.frequency,
      endsOn: rule.until ?? null,
      occurrenceCount: rule.count ?? null,
      timeZone,
    })
    .returning({ id: meetingRecurrences.id });
  if (!row) throw new ValidationError({ key: "meetings.createFailed" });
  return row.id;
}

type FollowingChange = {
  /** The edited occurrence, already locked. */
  anchor: MeetingRow;
  /** What the edit does to the anchor's time and place. */
  schedule: SchedulePlan;
  /** Every column the edit writes on the anchor. */
  patch: Partial<MeetingRow>;
  added: readonly string[];
  removed: readonly string[];
  timeZone: string;
  creatorZone: string;
};

/**
 * Applies an edit of one occurrence to it and all later ones. Only what actually changed is carried
 * forward, so an occurrence that was renamed on its own keeps that name when the time changes.
 * Outcomes always belong to the edited occurrence alone. A new day restarts the pattern from it; a
 * new time keeps each occurrence on its own day. Must run in the transaction that locked the anchor.
 */
export async function updateFollowing(tx: Tx, ctx: Ctx, change: FollowingChange): Promise<{ rescheduled: boolean; coversAgenda: boolean }> {
  const { anchor, schedule, patch, added, removed, timeZone } = change;
  const { recurrenceId, occurrenceDate, workspaceId } = anchor;
  if (!recurrenceId || !occurrenceDate) return { rescheduled: false, coversAgenda: true };
  const [rule] = await tx.select().from(meetingRecurrences).where(eq(meetingRecurrences.id, recurrenceId)).limit(1);
  if (!rule) throw new ValidationError({ key: "meetings.notFound" });
  const frequency = rule.frequency as RecurrenceFrequency;
  const rows = await tx
    .select()
    .from(meetings)
    .where(and(eq(meetings.recurrenceId, recurrenceId), gte(meetings.occurrenceDate, occurrenceDate)))
    .orderBy(asc(meetings.occurrenceDate))
    .for("update");

  const minuteOf = (instant: Date | null) => (instant ? zonedParts(instant, timeZone).minute : null);
  const next = schedule.patch;
  const newMinute = next.startsAt === undefined ? minuteOf(anchor.startsAt) : minuteOf(next.startsAt);
  const newDate = next.meetingDate ?? anchor.meetingDate;
  const timeChanged = newMinute !== minuteOf(anchor.startsAt);
  const dayChanged = newDate !== anchor.meetingDate;
  const differs = <K extends keyof MeetingRow>(key: K) => patch[key] !== undefined && patch[key] !== anchor[key];

  const shared: Partial<MeetingRow> = {};
  if (differs("title")) shared.title = patch.title;
  if (differs("videoUrl")) shared.videoUrl = patch.videoUrl;
  if (differs("kind")) shared.kind = patch.kind;
  if (differs("projectId")) shared.projectId = patch.projectId;

  const plans = rows.map((row) => {
    if (row.id === anchor.id) {
      return { row, patch: { ...patch }, claims: schedule.claims, moved: schedule.rescheduled, slot: newDate };
    }
    const slot =
      dayChanged && row.occurrenceDate
        ? stepDate(newDate, frequency, stepsBetween(occurrenceDate, row.occurrenceDate, frequency))
        : row.meetingDate;
    const minute = timeChanged ? newMinute : minuteOf(row.startsAt);
    const retime = timeChanged || (dayChanged && minute !== null);
    const plan = planSchedule(
      ctx,
      row,
      {
        startsAt: retime ? (minute === null ? null : zonedInstant(slot, minute, timeZone).toISOString()) : undefined,
        meetingDate: timeChanged || dayChanged ? slot : undefined,
        durationMinutes: differs("durationMinutes") ? patch.durationMinutes : undefined,
        placeId: differs("placeId") ? patch.placeId : undefined,
        location: differs("location") ? patch.location : undefined,
      },
      timeZone,
    );
    const rowPatch: Partial<MeetingRow> = { ...shared, ...plan.patch };
    if (plan.claims && !row.timeZone) rowPatch.timeZone = change.creatorZone;
    return { row, patch: rowPatch, claims: plan.claims, moved: plan.rescheduled, slot };
  });

  // Cancelled occurrences are kept in step but book nothing.
  const booking = plans.filter((plan) => plan.claims && !plan.row.archivedAt);
  const bookingIds = booking.map((plan) => plan.row.id);
  for (const placeId of new Set(booking.map((plan) => plan.claims as string))) {
    await assertPlaceBookable(workspaceId, placeId);
    const slots = booking
      .filter((plan) => plan.claims === placeId)
      .map(({ row, patch: p }) => ({
        date: p.meetingDate ?? row.meetingDate,
        startsAt: p.startsAt === undefined ? row.startsAt : p.startsAt,
        durationMinutes: p.durationMinutes === undefined ? row.durationMinutes : p.durationMinutes,
      }));
    await assertSeriesFree(workspaceId, placeId, slots, timeZone, bookingIds);
  }
  if (bookingIds.length > 0) {
    // Let go of the old slots first: a series shifted by its own interval would clash with itself.
    await tx.update(meetings).set({ placeId: null }).where(inArray(meetings.id, bookingIds));
  }

  // A new day starts a new rule from here, so the shifted days cannot collide with the old ones.
  let newRecurrenceId: string | null = null;
  if (dayChanged) {
    // ISO days sort as text.
    const last = [newDate, ...plans.map((plan) => plan.slot)].sort().at(-1) ?? newDate;
    newRecurrenceId = await insertRecurrence(tx, workspaceId, { frequency, until: last }, timeZone);
  }

  for (const plan of plans) {
    const values: Partial<MeetingRow> = { ...plan.patch };
    if (plan.claims && !plan.row.archivedAt) values.placeId = plan.claims;
    if (newRecurrenceId) Object.assign(values, { recurrenceId: newRecurrenceId, occurrenceDate: plan.slot });
    if (Object.keys(values).length === 0 && added.length === 0 && removed.length === 0) continue;
    await tx
      .update(meetings)
      .set({ ...values, updatedAt: sql`now()` })
      .where(eq(meetings.id, plan.row.id));
  }

  if (newRecurrenceId) {
    const [earlier] = await tx.select({ id: meetings.id }).from(meetings).where(eq(meetings.recurrenceId, recurrenceId)).limit(1);
    if (earlier) {
      await tx
        .update(meetingRecurrences)
        .set({ endsOn: addDays(occurrenceDate, -1), occurrenceCount: null })
        .where(eq(meetingRecurrences.id, recurrenceId));
    } else {
      await tx.delete(meetingRecurrences).where(eq(meetingRecurrences.id, recurrenceId));
    }
  }

  // The anchor's attendees are already written by the caller.
  const others = rows.filter((row) => row.id !== anchor.id).map((row) => row.id);
  if (others.length > 0 && removed.length > 0) {
    await tx
      .delete(meetingAttendees)
      .where(and(inArray(meetingAttendees.meetingId, others), inArray(meetingAttendees.userId, [...removed])));
  }
  if (others.length > 0 && added.length > 0) {
    await tx
      .insert(meetingAttendees)
      .values(others.flatMap((meetingId) => added.map((userId) => ({ meetingId, userId }))))
      .onConflictDoNothing();
  }

  const moved = plans.filter((plan) => plan.moved).map((plan) => plan.row.id);
  if (moved.length > 0) await tx.delete(meetingReminders).where(inArray(meetingReminders.meetingId, moved));

  // The shared agenda page may only be renamed when no occurrence outside this change uses it.
  const [outside] = await tx
    .select({ id: meetings.id })
    .from(meetings)
    .where(
      and(
        eq(meetings.agendaPageId, anchor.agendaPageId),
        notInArray(
          meetings.id,
          rows.map((row) => row.id),
        ),
      ),
    )
    .limit(1);
  return { rescheduled: moved.length > 0, coversAgenda: !outside };
}
