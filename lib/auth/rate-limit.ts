import { sql } from "drizzle-orm";
import { db } from "@/db/index";
import { rateLimits } from "@/db/schema/identity";
import { RateLimitError } from "@/lib/errors";
import { now } from "@/lib/time";

/**
 * Atomic fixed-window counter. A window that has elapsed is reset on the same
 * upsert that increments it, so concurrent requests cannot extend a window.
 */
export async function checkRateLimit(key: string, limit: number, windowMs: number): Promise<void> {
  const current = now();
  const cutoff = new Date(current.getTime() - windowMs);

  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, windowStart: current })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql<number>`case when ${rateLimits.windowStart} < ${cutoff} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: sql<Date>`case when ${rateLimits.windowStart} < ${cutoff} then ${current} else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count });

  if (row && row.count > limit) throw new RateLimitError();
}
