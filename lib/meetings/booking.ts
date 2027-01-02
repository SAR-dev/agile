import { and, eq, isNull, notInArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
import { places } from "@/db/schema/places";
import { isExclusionViolation } from "@/lib/db/unique";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { canArchiveMeeting, type MeetingRow, resolveMeetingDate } from "./access";
import { addDays, zonedInstant } from "./recurrence";
import type { UpdateMeetingInput } from "./schemas";

/** Length of a timed meeting in a place when none is given (the database trigger applies the same). */
export const DEFAULT_BOOKING_MINUTES = 30;

const taken = () => new ValidationError({ key: "meetings.placeTaken" }, { placeId: "taken" });

/** Turns the database's overlap refusal into the message people see. */
export function mapBookingError(error: unknown): never {
  if (isExclusionViolation(error)) throw taken();
  throw error;
}

/** The place must be a live one of this workspace to take a new or moved booking. */
export async function assertPlaceBookable(workspaceId: string, placeId: string): Promise<void> {
  const [row] = await db
    .select({ archivedAt: places.archivedAt })
    .from(places)
    .where(and(eq(places.id, placeId), eq(places.workspaceId, workspaceId)))
    .limit(1);
  if (!row) throw new ValidationError({ key: "places.notFound" }, { placeId: "invalid" });
  if (row.archivedAt) throw new ValidationError({ key: "places.archived" }, { placeId: "archived" });
}

/**
 * Early answer for a clash, so that a refused create leaves no agenda page behind. The exclusion
 * constraint is what actually guarantees it: two requests can both pass this check.
 */
export async function assertPlaceFree(
  workspaceId: string,
  slot: { placeId: string; startsAt: string | null; durationMinutes: number | null; meetingDate: string; timeZone: string },
): Promise<void> {
  const from = slot.startsAt
    ? sql`${slot.startsAt}::timestamptz`
    : sql`(${slot.meetingDate}::date::timestamp AT TIME ZONE ${slot.timeZone})`;
  const to = slot.startsAt
    ? sql`(${slot.startsAt}::timestamptz + make_interval(mins => ${slot.durationMinutes ?? DEFAULT_BOOKING_MINUTES}::int))`
    : sql`((${slot.meetingDate}::date + 1)::timestamp AT TIME ZONE ${slot.timeZone})`;
  const [clash] = await db
    .select({ id: meetings.id })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        eq(meetings.placeId, slot.placeId),
        isNull(meetings.archivedAt),
        sql`tstzrange(${meetings.bookedFrom}, ${meetings.bookedTo}) && tstzrange(${from}, ${to})`,
      ),
    )
    .limit(1);
  if (clash) throw taken();
}

export type SeriesSlot = { date: string; startsAt: Date | null; durationMinutes: number | null };

/**
 * `assertPlaceFree` for a whole series: refuses with every clashing day listed. As there, the
 * exclusion constraint is the guarantee; this gives the useful message.
 */
export async function assertSeriesFree(
  workspaceId: string,
  placeId: string,
  slots: readonly SeriesSlot[],
  timeZone: string,
  /** Meetings being moved: their current bookings do not count. */
  excludeIds: readonly string[] = [],
): Promise<void> {
  const ranges = slots.map((slot) => {
    const from = slot.startsAt ?? zonedInstant(slot.date, 0, timeZone);
    const to = slot.startsAt
      ? new Date(from.getTime() + (slot.durationMinutes ?? DEFAULT_BOOKING_MINUTES) * 60_000)
      : zonedInstant(addDays(slot.date, 1), 0, timeZone);
    return { date: slot.date, from, to };
  });
  if (ranges.length === 0) return;
  const first = new Date(Math.min(...ranges.map((r) => r.from.getTime()))).toISOString();
  const last = new Date(Math.max(...ranges.map((r) => r.to.getTime()))).toISOString();
  const held = await db
    .select({ from: meetings.bookedFrom, to: meetings.bookedTo })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        eq(meetings.placeId, placeId),
        isNull(meetings.archivedAt),
        excludeIds.length > 0 ? notInArray(meetings.id, [...excludeIds]) : undefined,
        sql`tstzrange(${meetings.bookedFrom}, ${meetings.bookedTo}) && tstzrange(${first}::timestamptz, ${last}::timestamptz)`,
      ),
    );
  const clashes = ranges.filter((r) => held.some((h) => h.from && h.to && h.from < r.to && r.from < h.to)).map((r) => r.date);
  if (clashes.length > 0) {
    throw new ValidationError({ key: "meetings.seriesClash", values: { dates: clashes.join(", ") } }, { placeId: "taken" });
  }
}

const minuteOf = (instant: string | Date | null) => (instant ? Math.floor(new Date(instant).getTime() / 60_000) : null);

type Change = Pick<UpdateMeetingInput, "startsAt" | "meetingDate" | "durationMinutes" | "location" | "placeId">;

export type SchedulePlan = {
  /** Columns to write for when and where. */
  patch: Partial<MeetingRow>;
  /** The day or the start moved: reminders and notifications follow. */
  rescheduled: boolean;
  /** The place id to validate before writing, or null when no new booking is being made. */
  claims: string | null;
};

/**
 * What an update does to a meeting's time and place, and whether the caller may do it. Only the
 * creator and workspace owners may move a meeting that holds a place; everyone else may still edit
 * the rest of it. Call with the row locked, so the decision cannot race another writer.
 */
export function planSchedule(ctx: Ctx, current: MeetingRow, input: Change, timeZone: string): SchedulePlan {
  const booked = current.placeId !== null;
  // Free text given for a meeting in a place moves it out of that place.
  const placeId = input.placeId !== undefined ? input.placeId : input.location?.trim() ? null : current.placeId;
  const placeChanged = placeId !== current.placeId;

  // A day-only change on a timed meeting would leave the instant on the old day. Callers must send the new
  // start too (or `startsAt: null` to make it all-day); the UI always does, so this guards direct API use.
  if (input.startsAt === undefined && input.meetingDate !== undefined && current.startsAt && input.meetingDate !== current.meetingDate) {
    throw new ValidationError({ key: "meetings.dateNeedsStart" }, { startsAt: "required" });
  }

  // A booked meeting's form resends the start it was shown, cut to the minute and possibly from another
  // zone than the creator's. Neither is a move, so the stored instant and day are kept.
  const sameStart = booked && input.startsAt !== undefined && minuteOf(input.startsAt) === minuteOf(current.startsAt);
  const startsAt = input.startsAt === undefined || sameStart ? undefined : input.startsAt;
  const keepDay = sameStart && current.startsAt !== null;
  const meetingDate = keepDay ? undefined : resolveMeetingDate({ meetingDate: input.meetingDate, startsAt: input.startsAt }, timeZone);

  const startMoved = startsAt !== undefined && (startsAt ? new Date(startsAt).getTime() : null) !== (current.startsAt?.getTime() ?? null);
  const dayMoved = meetingDate !== undefined && meetingDate !== current.meetingDate;
  const timed = (startsAt === undefined ? current.startsAt : startsAt) !== null;
  const durationChanged =
    input.durationMinutes !== undefined &&
    (input.durationMinutes ?? (booked && timed ? DEFAULT_BOOKING_MINUTES : null)) !== current.durationMinutes;

  const slotChanged = startMoved || dayMoved || durationChanged || placeChanged;
  if (booked && slotChanged && !canArchiveMeeting(ctx, current.workspaceId, current)) {
    throw new ForbiddenError({ key: "meetings.bookingForbidden" });
  }

  const patch: Partial<MeetingRow> = {};
  if (startsAt !== undefined) patch.startsAt = startsAt ? new Date(startsAt) : null;
  if (meetingDate !== undefined) patch.meetingDate = meetingDate;
  if (input.durationMinutes !== undefined) patch.durationMinutes = input.durationMinutes;
  if (placeChanged) patch.placeId = placeId;
  if (placeId) patch.location = null;
  else if (input.location !== undefined) patch.location = input.location?.trim() ? input.location.trim() : null;

  return { patch, rescheduled: startMoved || dayMoved, claims: slotChanged ? placeId : null };
}
