import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import type { Ctx } from "@/lib/permissions/can";
import { countTickets, listTicketsPage } from "@/lib/tickets/read-model";
import { defaultStatus, ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { defaultType, ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  await ensureDefaultStatuses(workspace.id);
  await ensureDefaultTypes(workspace.id);
  const status = await defaultStatus(workspace.id);
  const type = await defaultType(workspace.id);
  let n = 0;
  const mk = async (title: string, startDate: string | null, dueDate: string | null) => {
    n += 1;
    const [row] = await db
      .insert(I)
      .values({
        projectId: project.id,
        number: n,
        typeId: type.id,
        title,
        statusId: status.id,
        reporterId: owner.id,
        startDate,
        dueDate,
        rank: `a${n}`,
      })
      .returning();
    if (!row) throw new Error("fixture failed");
    return row;
  };
  const startOnly = await mk("start only", "2026-03-01", null);
  const dueOnly = await mk("due only", null, "2026-03-05");
  const both = await mk("both", "2026-03-02", "2026-03-09");
  const neither = await mk("neither", null, null);
  return { workspace, ctx, startOnly, dueOnly, both, neither };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("`dated` ticket filter", () => {
  it("keeps tickets with a start date, a due date or both, and drops undated ones", async () => {
    const s = await setup();
    const page = await listTicketsPage(s.ctx, s.workspace.id, "ENG", { dated: true, limit: 50 });
    expect(page.items.map((ticket) => ticket.id).sort()).toEqual([s.startOnly.id, s.dueOnly.id, s.both.id].sort());
  });

  it("is the inverse of `undated`", async () => {
    const s = await setup();
    const undated = await listTicketsPage(s.ctx, s.workspace.id, "ENG", { undated: true, limit: 50 });
    expect(undated.items.map((ticket) => ticket.id)).toEqual([s.neither.id]);
  });

  it("counts the same rows and composes with other filters", async () => {
    const s = await setup();
    expect(await countTickets(s.ctx, s.workspace.id, "ENG", { dated: true })).toBe(3);
    expect(await countTickets(s.ctx, s.workspace.id, "ENG", { dated: true, dueBefore: "2026-03-06" })).toBe(1);
    expect(await countTickets(s.ctx, s.workspace.id, "ENG", { dated: true, category: "done" })).toBe(0);
  });
});
