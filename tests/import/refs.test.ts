import { describe, expect, it, vi } from "vitest";
import { findImportRef, recordImportRef } from "@/lib/import/refs";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function workspaceId(slug: string): Promise<string> {
  const owner = await createUser();
  return (await createWorkspace({ ownerId: owner.id, slug })).id;
}

describe("import_refs", () => {
  it("records and finds a source object mapping per workspace", async () => {
    await resetTestDb();
    const first = await workspaceId("refs-a");
    const second = await workspaceId("refs-b");
    const entityId = crypto.randomUUID();
    await recordImportRef({ workspaceId: first, source: "jira", externalId: "10042", entityType: "ticket", entityId });
    expect(await findImportRef(first, "jira", "10042")).toEqual({ entityType: "ticket", entityId });
    expect(await findImportRef(first, "confluence", "10042")).toBeNull();
    // The same source object can be imported into another workspace (rehearsal).
    expect(await findImportRef(second, "jira", "10042")).toBeNull();
  });

  it("is unique per workspace, source and external id; re-recording is a no-op", async () => {
    await resetTestDb();
    const workspace = await workspaceId("refs-c");
    const first = crypto.randomUUID();
    await recordImportRef({ workspaceId: workspace, source: "jira", externalId: "10042", entityType: "ticket", entityId: first });
    await recordImportRef({
      workspaceId: workspace,
      source: "jira",
      externalId: "10042",
      entityType: "ticket",
      entityId: crypto.randomUUID(),
    });
    expect((await findImportRef(workspace, "jira", "10042"))?.entityId).toBe(first);
  });
});
