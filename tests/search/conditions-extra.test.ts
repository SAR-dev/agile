import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { parsedConditions } from "@/lib/search/conditions";
import type { ParsedSearch } from "@/lib/search/query";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const base: ParsedSearch = {
  text: "",
  labels: [],
  fields: [],
};

beforeEach(async () => {
  await resetTestDb();
});

describe("parsedConditions", () => {
  it("resolves workspace-scoped names and falls back to false for unknown names", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ctx = await loadCtxForUser(owner.id);

    const known = await parsedConditions(ctx, workspace.id, {
      ...base,
      ticketKey: { projectKey: "ENG", number: 1 },
      status: "Todo",
      assignee: "Ada",
      priority: "high",
      due: "overdue",
    });
    expect(known.filter(Boolean).length).toBeGreaterThan(0);

    const unknown = await parsedConditions(ctx, workspace.id, {
      ...base,
      status: "No such status",
      labels: ["No such label"],
    });
    expect(unknown.filter(Boolean).length).toBe(2);
  });
});
