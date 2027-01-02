import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/db/index";
import { memberLeave } from "@/db/schema/leave";
import { NotFoundError } from "@/lib/errors";
import { addDays } from "@/lib/meetings/recurrence";
import type { Ctx } from "@/lib/permissions/can";
import { assertCan } from "@/lib/permissions/can";

export type LeaveView = { id: string; userId: string; startsOn: string; endsOn: string };

/** Leave that touches `[from, to]` (`to` open when omitted), for the given members. */
export async function listLeave(
  ctx: Ctx,
  workspaceId: string,
  opts: { userIds: readonly string[]; from: string; to?: string },
): Promise<LeaveView[]> {
  assertCan(ctx, "meeting:view", { workspaceId });
  if (opts.userIds.length === 0) return [];
  return db
    .select({ id: memberLeave.id, userId: memberLeave.userId, startsOn: memberLeave.startsOn, endsOn: memberLeave.endsOn })
    .from(memberLeave)
    .where(
      and(
        eq(memberLeave.workspaceId, workspaceId),
        inArray(memberLeave.userId, [...opts.userIds]),
        gte(memberLeave.endsOn, opts.from),
        opts.to ? lte(memberLeave.startsOn, opts.to) : undefined,
      ),
    )
    .orderBy(asc(memberLeave.startsOn), asc(memberLeave.id));
}

/** Records the caller's own leave. */
export async function addLeave(ctx: Ctx, workspaceId: string, input: { startsOn: string; endsOn: string }): Promise<void> {
  assertCan(ctx, "meeting:edit", { workspaceId });
  await db.insert(memberLeave).values({ workspaceId, userId: ctx.userId, startsOn: input.startsOn, endsOn: input.endsOn });
}

/** Removes the caller's own leave; anyone else's reads as not found. */
export async function removeLeave(ctx: Ctx, workspaceId: string, leaveId: string): Promise<void> {
  assertCan(ctx, "meeting:edit", { workspaceId });
  const removed = await db
    .delete(memberLeave)
    .where(and(eq(memberLeave.id, leaveId), eq(memberLeave.workspaceId, workspaceId), eq(memberLeave.userId, ctx.userId)))
    .returning({ id: memberLeave.id });
  if (removed.length === 0) throw new NotFoundError({ key: "meetings.leaveNotFound" });
}

/** The days of `[from, to]` covered by any of the entries, in order. */
export function leaveDays(entries: readonly Pick<LeaveView, "startsOn" | "endsOn">[], from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (entries.some((entry) => entry.startsOn <= day && day <= entry.endsOn)) days.push(day);
  }
  return days;
}
