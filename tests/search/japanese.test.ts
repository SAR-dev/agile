import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { tickets } from "@/db/schema/tickets";
import type { Ctx } from "@/lib/permissions/can";
import { globalSearch } from "@/lib/search/service";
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

async function setup() {
  const user = await createUser();
  const workspace = await createWorkspace({ ownerId: user.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ticket = await createTicket({ projectId: project.id, reporterId: user.id, title: "ログイン画面の不具合" });
  await db
    .update(tickets)
    .set({ descriptionText: "ログイン画面の表示がおかしい。再現手順を確認してください。" })
    .where(eq(tickets.id, ticket.id));
  const ctx: Ctx = {
    userId: user.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  return { user, workspace, project, ticket, ctx };
}

describe("Japanese search", () => {
  it("finds a Japanese word inside the ticket body", async () => {
    const s = await setup();
    const hits = await globalSearch(s.ctx, s.workspace.id, { q: "表示" });
    expect(hits.tickets).toHaveLength(1);
    expect(hits.tickets[0]?.snippet).toContain("表示");
  });

  it("finds short two-character queries", async () => {
    const s = await setup();
    expect((await globalSearch(s.ctx, s.workspace.id, { q: "画面" })).tickets).toHaveLength(1);
  });

  it("still finds English terms through full-text search", async () => {
    const s = await setup();
    const englishTicket = await createTicket({ projectId: s.project.id, reporterId: s.user.id, title: "Checkout crash" });
    await db.update(tickets).set({ descriptionText: "The checkout page throws on submit." }).where(eq(tickets.id, englishTicket.id));
    const hits = await globalSearch(s.ctx, s.workspace.id, { q: "checkout" });
    expect(hits.tickets.map((hit) => hit.id)).toContain(englishTicket.id);
  });

  it("does not leak another workspace's content", async () => {
    const s = await setup();
    const stranger = await createUser();
    const otherWorkspace = await createWorkspace({ ownerId: stranger.id });
    const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "OTH" });
    await createTicket({ projectId: otherProject.id, reporterId: stranger.id, title: "秘密の表示バグ" });

    expect((await globalSearch(s.ctx, s.workspace.id, { q: "秘密" })).tickets).toHaveLength(0);
    // Asking for the other workspace directly is not allowed either.
    await expect(globalSearch(s.ctx, otherWorkspace.id, { q: "秘密" })).rejects.toThrow();
  });
});
