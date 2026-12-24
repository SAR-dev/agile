import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ticketLinks } from "@/db/schema/tickets";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { linkTicket } from "@/lib/tickets/links";
import { formatTicketKey } from "@/lib/utils";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup(count = 3) {
  const owner = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const other = await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  const keys: string[] = [];
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    // The middle ticket lives in another project: a loop can cross projects.
    const target = index === 1 ? other : project;
    const ticket = await createTicket({ projectId: target.id });
    keys.push(formatTicketKey(target.key, ticket.number));
    ids.push(ticket.id);
  }
  const link = (from: number, to: number, relation: "blocks" | "is blocked by" | "relates to" = "blocks") =>
    linkTicket(ctx, workspace.id, keys[from] as string, keys[to] as string, relation);
  return { link, ids };
}

async function linkCount(): Promise<number> {
  const rows = await db.select({ count: sql<number>`count(*)::int` }).from(ticketLinks);
  return rows[0]?.count ?? 0;
}

beforeEach(resetTestDb);

describe("blocks link loops", () => {
  it("rejects a link that closes a longer chain, in either wording", async () => {
    const { link } = await setup();
    await link(0, 1);
    await link(1, 2);
    await expect(link(2, 0)).rejects.toThrow("dependency loop");
    await expect(link(0, 2, "is blocked by")).rejects.toThrow(ValidationError);
    expect(await linkCount()).toBe(2);
  });

  it("allows a shortcut along the same direction and non-blocking links back", async () => {
    const { link } = await setup();
    await link(0, 1);
    await link(1, 2);
    await link(0, 2);
    await link(2, 0, "relates to");
    expect(await linkCount()).toBe(4);
  });

  it("counts links through a deleted ticket, which can be restored", async () => {
    const { link, ids } = await setup();
    await link(0, 1);
    await link(1, 2);
    await db.execute(sql`update tickets set deleted_at = now() where id = ${ids[1]}`);
    await expect(link(2, 0)).rejects.toThrow(ValidationError);
  });

  it("lets only one of two concurrent links that together form a loop through", async () => {
    const { link } = await setup(4);
    await link(0, 1);
    await link(2, 3);
    const results = await Promise.allSettled([link(1, 2), link(3, 0)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await linkCount()).toBe(3);
  });
});
