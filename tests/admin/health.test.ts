import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { getSystemHealth } from "@/lib/admin/health";
import { resetTestDb } from "../factories/test-db";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("system health", () => {
  it("reports storage unreachable when RustFS health fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false }) as Response),
    );
    const health = await getSystemHealth();
    expect(health.storageReachable).toBe(false);
    expect(health.database).toBe("ok");
  });

  it("reports storage reachable when RustFS answers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true }) as Response),
    );
    expect((await getSystemHealth()).storageReachable).toBe(true);
  });

  it("reports the database down when the probe query throws", async () => {
    const execute = vi.spyOn(db, "execute").mockRejectedValueOnce(new Error("db down"));
    const health = await getSystemHealth();
    expect(health.database).toBe("down");
    expect(execute).toHaveBeenCalled();
  });
});
