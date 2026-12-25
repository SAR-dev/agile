import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";

/**
 * Readiness semantics: 200 only when the database answers, all journal
 * migrations are applied, and storage is reachable.
 */

const state = vi.hoisted(() => ({
  dbDown: false,
  applied: 0,
  storageDown: false,
}));

vi.mock("@/db/index", () => ({
  pool: {
    query: async (sql: string) => {
      if (state.dbDown) throw new Error("database unavailable");
      if (sql.includes("__drizzle_migrations")) return { rows: [{ n: state.applied }] };
      return { rows: [{ "?column?": 1 }] };
    },
  },
}));

vi.mock("@/lib/storage/s3", () => ({
  BUCKET: "attachments-test",
  s3: {
    send: async () => {
      if (state.storageDown) throw new Error("storage unreachable");
      return {};
    },
  },
}));

const journal = JSON.parse(readFileSync(path.join(process.cwd(), "db/migrations/meta/_journal.json"), "utf8")) as {
  entries: unknown[];
};

describe("GET /api/health readiness", () => {
  it("is 200 with all checks passing when migrations are current", async () => {
    state.dbDown = false;
    state.storageDown = false;
    state.applied = journal.entries.length;
    const res = await GET(new Request("https://example.test/api/health"));
    expect(res.status).toBe(200);
    await expect(res.clone().json()).resolves.toMatchObject({ status: "ok", checks: { database: true, migrations: true, storage: true } });
  });

  it("is 503 when migrations lag the journal", async () => {
    state.applied = journal.entries.length - 1;
    const res = await GET(new Request("https://example.test/api/health"));
    expect(res.status).toBe(503);
    await expect(res.clone().json()).resolves.toMatchObject({ status: "unavailable", checks: { database: true, migrations: false } });
  });

  it("is 503 when storage is unreachable", async () => {
    state.applied = journal.entries.length;
    state.storageDown = true;
    const res = await GET(new Request("https://example.test/api/health"));
    expect(res.status).toBe(503);
    await expect(res.clone().json()).resolves.toMatchObject({ checks: { storage: false } });
    state.storageDown = false;
  });

  it("is 503 when the database is down", async () => {
    state.dbDown = true;
    const res = await GET(new Request("https://example.test/api/health"));
    expect(res.status).toBe(503);
    await expect(res.clone().json()).resolves.toMatchObject({ checks: { database: false, migrations: false } });
    state.dbDown = false;
  });
});
