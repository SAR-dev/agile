import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "@/lib/permissions/can";
import { globalSearch } from "@/lib/search/service";
import { listTickets } from "@/lib/tickets/read-model-list";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

beforeEach(async () => {
  await resetTestDb();
});

describe("LIKE wildcard escaping", () => {
  it("treats % and _ literally in main search and ticket list search", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    const hit = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Reach 100% coverage" });
    await createTicket({ projectId: project.id, reporterId: owner.id, title: "Unrelated milestone" });

    for (const query of ["%", "100%"]) {
      const search = await globalSearch(ctx, workspace.id, { q: query });
      expect(search.tickets.map((row) => row.id)).toEqual([hit.id]);
      const list = await listTickets(ctx, workspace.id, "ENG", { search: query });
      expect(list.map((row) => row.id)).toEqual([hit.id]);
    }
  });
});
