import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { workPlanItems } from "@/db/schema/day-plan";
import { userSettings } from "@/db/schema/identity";
import { zonedParts } from "@/lib/calendar/zoned";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { roundSpan, roundStartDown } from "./time";
import type { SessionView } from "./types";

/** Helpers shared by the Day plan services (items and sessions in service.ts, reports in reports.ts). */

/** A forgotten timer is stored as at most this much time; the rest is dropped and the row is flagged for editing. */
export const MAX_SESSION_SECONDS = 12 * 60 * 60;

export const itemColumns = {
  id: workPlanItems.id,
  day: workPlanItems.day,
  sourceType: workPlanItems.sourceType,
  sourceId: workPlanItems.sourceId,
  status: workPlanItems.status,
  note: workPlanItems.note,
  plannedStartAt: workPlanItems.plannedStartAt,
  plannedEndAt: workPlanItems.plannedEndAt,
  plainText: workPlanItems.planText,
  blocked: workPlanItems.blocked,
  blockedReason: workPlanItems.blockedReason,
  hidden: workPlanItems.hiddenFromOthers,
  rank: workPlanItems.rank,
  userId: workPlanItems.userId,
};

/** Every entry point starts here: a session in the workspace is required, and the system role adds nothing. */
export function scope(ctx: Ctx, workspaceId: string): void {
  assertCan(ctx, "workspace:view", { workspaceId });
}

/** The viewer's stored timezone, unless the caller names one (the whole day/report axis is in the viewer's zone). */
export async function timeZoneFor(ctx: Ctx, requested?: string): Promise<string> {
  if (requested) return requested;
  const [row] = await db.select({ timezone: userSettings.timezone }).from(userSettings).where(eq(userSettings.userId, ctx.userId)).limit(1);
  return row?.timezone ?? "UTC";
}

export function todayIn(timeZone: string): string {
  return zonedParts(now(), timeZone).date;
}

/** Where a session's counted time stops: its end (or now), never more than the cap after its start. */
export function effectiveEnd(startedAt: Date, endedAt: Date | null): Date {
  return new Date(Math.min((endedAt ?? now()).getTime(), startedAt.getTime() + MAX_SESSION_SECONDS * 1000));
}

export function sessionSeconds(startedAt: Date, endedAt: Date | null): number {
  return Math.max(0, Math.round(((endedAt ?? now()).getTime() - startedAt.getTime()) / 1000));
}

/**
 * A session as shown: the exact stored times rounded outward to half hours
 * on `timeZone`'s clock (start down, end up, at least one slot). The cap
 * flag is judged on the exact length before rounding.
 */
export function toSessionView(row: { id: string; startedAt: Date; endedAt: Date | null }, timeZone = "UTC"): SessionView {
  const seconds = Math.min(sessionSeconds(row.startedAt, row.endedAt), MAX_SESSION_SECONDS);
  const span = row.endedAt ? roundSpan(row.startedAt, row.endedAt, timeZone) : null;
  return {
    id: row.id,
    startedAt: (span?.start ?? roundStartDown(row.startedAt, timeZone)).toISOString(),
    endedAt: span?.end.toISOString() ?? null,
    flagged: seconds >= MAX_SESSION_SECONDS,
  };
}
