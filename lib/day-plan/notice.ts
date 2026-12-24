import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";

/**
 * The Day plan first-use notice: it explains that whatever is added to the plan
 * (titles included) is visible to the whole workspace. It is acknowledged once
 * per person and gates adding or starting from every entry point until then.
 */
export async function dayPlanNoticeSeen(ctx: Ctx): Promise<boolean> {
  const [row] = await db
    .select({ seen: userSettings.dayPlanNoticeSeen })
    .from(userSettings)
    .where(eq(userSettings.userId, ctx.userId))
    .limit(1);
  return row?.seen ?? false;
}

/** Refuses to add or start anything for someone who has not confirmed the notice. */
export async function assertDayPlanNotice(ctx: Ctx): Promise<void> {
  if (!(await dayPlanNoticeSeen(ctx))) throw new ValidationError({ key: "dayPlan.noticeRequired" });
}

export async function acknowledgeDayPlanNotice(ctx: Ctx): Promise<{ seen: true }> {
  await db
    .insert(userSettings)
    .values({ userId: ctx.userId, dayPlanNoticeSeen: true })
    .onConflictDoUpdate({ target: userSettings.userId, set: { dayPlanNoticeSeen: true } });
  return { seen: true };
}
