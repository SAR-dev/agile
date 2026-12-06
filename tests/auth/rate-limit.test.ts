import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/index";
import { rateLimits } from "@/db/schema/identity";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { RateLimitError } from "@/lib/errors";
import { setNow } from "@/lib/time";
import { resetAuthDb } from "./helpers";

describe("checkRateLimit", () => {
  let base: Date;

  beforeEach(async () => {
    await resetAuthDb();
    base = new Date("2026-12-06T12:00:00.000Z");
    setNow(base);
  });

  afterEach(() => setNow(null));

  it("throws only after the limit is exceeded", async () => {
    await checkRateLimit("login:ip:203.0.113.7", 2, 60_000);
    await checkRateLimit("login:ip:203.0.113.7", 2, 60_000);
    await expect(checkRateLimit("login:ip:203.0.113.7", 2, 60_000)).rejects.toBeInstanceOf(RateLimitError);

    const rows = await db.select().from(rateLimits);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.count).toBe(3);
  });

  it("resets the counter when the window has elapsed", async () => {
    await checkRateLimit("verify:ip:203.0.113.8", 1, 60_000);
    await expect(checkRateLimit("verify:ip:203.0.113.8", 1, 60_000)).rejects.toBeInstanceOf(RateLimitError);

    setNow(new Date(base.getTime() + 61_000));
    await checkRateLimit("verify:ip:203.0.113.8", 1, 60_000);
    const rows = await db.select().from(rateLimits);
    expect(rows[0]?.count).toBe(1);
    expect(rows[0]?.windowStart.getTime()).toBe(base.getTime() + 61_000);
  });
});
