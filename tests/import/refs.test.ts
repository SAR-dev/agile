import { describe, expect, it, vi } from "vitest";
import { findImportRef, recordImportRef } from "@/lib/import/refs";
import { resetTestDb } from "../factories/test-db";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

describe("import_refs", () => {
  it("records and finds a source object mapping", async () => {
    await resetTestDb();
    const entityId = crypto.randomUUID();
    await recordImportRef({ source: "jira", externalId: "10042", entityType: "issue", entityId });
    expect(await findImportRef("jira", "10042")).toEqual({ entityType: "issue", entityId });
    expect(await findImportRef("confluence", "10042")).toBeNull();
  });

  it("is unique per source and external id, and re-recording is a no-op", async () => {
    await resetTestDb();
    const first = crypto.randomUUID();
    await recordImportRef({ source: "jira", externalId: "10042", entityType: "issue", entityId: first });
    await recordImportRef({ source: "jira", externalId: "10042", entityType: "issue", entityId: crypto.randomUUID() });
    expect((await findImportRef("jira", "10042"))?.entityId).toBe(first);
  });
});
