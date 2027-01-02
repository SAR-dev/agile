import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
import { MINUTES_PER_DAY } from "@/lib/calendar/week-layout";
import { zonedParts } from "@/lib/calendar/zoned";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";
import { listPlaces } from "./service";
import type { PlaceView } from "./types";

export type PlaceBlock = { id: string; title: string; startMinute: number; endMinute: number };
export type PlaceColumn = PlaceView & { blocks: PlaceBlock[] };

/** Bookings that overlap `[from, to)`. */
const overlapping = (workspaceId: string, from: ReturnType<typeof sql>, to: ReturnType<typeof sql>) =>
  and(
    eq(meetings.workspaceId, workspaceId),
    isNotNull(meetings.bookedFrom),
    sql`tstzrange(${meetings.bookedFrom}, ${meetings.bookedTo}) && tstzrange(${from}, ${to})`,
  );

/**
 * One day in the viewer's zone, one column per place. A booking running over midnight is cut at the
 * edges of the day. Archived places appear only while they still hold a booking that day.
 */
export async function loadPlaceDay(ctx: Ctx, workspaceId: string, date: string, timeZone: string): Promise<PlaceColumn[]> {
  assertCan(ctx, "meeting:view", { workspaceId });
  const from = sql`(${date}::date::timestamp AT TIME ZONE ${timeZone})`;
  const to = sql`((${date}::date + 1)::timestamp AT TIME ZONE ${timeZone})`;
  const [all, rows] = await Promise.all([
    listPlaces(ctx, workspaceId, { includeArchived: true }),
    db
      .select({
        id: meetings.id,
        title: meetings.title,
        placeId: meetings.placeId,
        bookedFrom: meetings.bookedFrom,
        bookedTo: meetings.bookedTo,
      })
      .from(meetings)
      .where(overlapping(workspaceId, from, to))
      .orderBy(asc(meetings.bookedFrom)),
  ]);
  const minuteOn = (instant: Date) => {
    const parts = zonedParts(instant, timeZone);
    if (parts.date < date) return 0;
    return parts.date > date ? MINUTES_PER_DAY : parts.minute;
  };
  const blocks = new Map<string, PlaceBlock[]>();
  for (const row of rows) {
    if (!row.placeId || !row.bookedFrom || !row.bookedTo) continue;
    const list = blocks.get(row.placeId) ?? [];
    list.push({ id: row.id, title: row.title, startMinute: minuteOn(row.bookedFrom), endMinute: minuteOn(row.bookedTo) });
    blocks.set(row.placeId, list);
  }
  return all.filter((place) => !place.archived || blocks.has(place.id)).map((place) => ({ ...place, blocks: blocks.get(place.id) ?? [] }));
}

/** Live places with no booking in the slot that starts at `date` `time` on the viewer's clock. */
export async function findFreePlaces(
  ctx: Ctx,
  workspaceId: string,
  slot: { date: string; time: string; durationMinutes: number; timeZone: string },
): Promise<PlaceView[]> {
  assertCan(ctx, "meeting:view", { workspaceId });
  const from = sql`(${`${slot.date} ${slot.time}`}::timestamp AT TIME ZONE ${slot.timeZone})`;
  const to = sql`(${from} + make_interval(mins => ${slot.durationMinutes}::int))`;
  const [all, busy] = await Promise.all([
    listPlaces(ctx, workspaceId),
    db
      .select({ placeId: meetings.placeId })
      .from(meetings)
      .where(overlapping(workspaceId, from, to)),
  ]);
  const held = new Set(busy.map((row) => row.placeId));
  return all.filter((place) => !held.has(place.id));
}
