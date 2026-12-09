import { describe, expect, it, vi } from "vitest";
import { retryAfterMs, withRetry } from "@/lib/import/backoff";

describe("retryAfterMs", () => {
  it("parses delta-seconds", () => {
    expect(retryAfterMs("120")).toBe(120_000);
    expect(retryAfterMs(" 1 ")).toBe(1000);
  });

  it("parses an HTTP date", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    expect(retryAfterMs("Wed, 09 Dec 2026 10:00:30 GMT", now)).toBe(30_000);
  });

  it("ignores invalid or missing values", () => {
    expect(retryAfterMs(null)).toBeNull();
    expect(retryAfterMs("soon")).toBeNull();
    expect(retryAfterMs("")).toBeNull();
  });
});

describe("withRetry", () => {
  it("retries with backoff and returns the result", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const result = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw new Error("flaky");
        return "ok";
      },
      { attempts: 3, baseMs: 100, sleep: async (ms) => void sleeps.push(ms), jitter: () => 0 },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it("prefers the Retry-After delay from the error", async () => {
    const sleeps: number[] = [];
    const error = { status: 429, retryAfter: 5_000 };
    await withRetry(
      async () => {
        throw error;
      },
      { attempts: 2, retryAfter: (value) => (value as { retryAfter: number }).retryAfter, sleep: async (ms) => void sleeps.push(ms) },
    ).catch(() => undefined);
    expect(sleeps).toEqual([5_000]);
  });

  it("rethrows the last error after the attempts are used up", async () => {
    const fn = vi.fn(async () => {
      throw new Error("always");
    });
    await expect(withRetry(fn, { attempts: 2, sleep: async () => undefined })).rejects.toThrow("always");
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
