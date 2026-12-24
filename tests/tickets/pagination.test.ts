import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { tickets as I } from "@/db/schema/tickets";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { decodeTicketCursor, encodeTicketCursor, parseTicketSort } from "@/lib/tickets/pagination";
import { listTicketsPage } from "@/lib/tickets/read-model";
import { defaultStatus, ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { defaultType, ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

describe("cursor codec", () => {
  it("round-trips each sort and rejects tampered or mismatched cursors", () => {
    const updated = encodeTicketCursor({ s: "updated", id: "11111111-1111-4111-8111-111111111111", ts: "2026-12-11T10:00:00.000Z" });
    expect(decodeTicketCursor(updated, "updated")).toMatchObject({ id: "11111111-1111-4111-8111-111111111111" });
    expect(decodeTicketCursor(updated, "created")).toBeNull();
    expect(decodeTicketCursor("not-a-cursor!!", "updated")).toBeNull();
    expect(decodeTicketCursor("", "updated")).toBeNull();
    const badId = encodeTicketCursor({ s: "updated", id: "not-a-uuid", ts: "2026-12-11T10:00:00.000Z" });
    expect(decodeTicketCursor(badId, "updated")).toBeNull();

    const due = encodeTicketCursor({
      s: "due",
      id: "22222222-2222-4222-8222-222222222222",
      ts: "2026-12-11T10:00:00.000Z",
      due: null,
    });
    expect(decodeTicketCursor(due, "due")?.due).toBeNull();
  });

  it("parses sorts with an updated fallback", () => {
    expect(parseTicketSort("due")).toBe("due");
    expect(parseTicketSort("priority")).toBe("priority");
    expect(parseTicketSort("bogus")).toBe("updated");
    expect(parseTicketSort(undefined)).toBe("updated");
    expect(parseTicketSort("bogus", "rank")).toBe("rank");
  });
});

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  // Insert directly with explicit timestamps: the set_updated_at trigger
  // would overwrite them on UPDATE.
  await ensureDefaultStatuses(workspace.id);
  await ensureDefaultTypes(workspace.id);
  const status = await defaultStatus(workspace.id);
  const type = await defaultType(workspace.id);
  let n = 0;
  const mk = async (title: string, updatedAt: string, createdAt: string, dueDate: string | null, priority: string) => {
    n += 1;
    const [row] = await db
      .insert(I)
      .values({
        projectId: project.id,
        number: n,
        typeId: type.id,
        title,
        statusId: status.id,
        priority: priority as never,
        reporterId: owner.id,
        dueDate,
        rank: `a${n}`,
        createdAt: new Date(createdAt),
        updatedAt: new Date(updatedAt),
      })
      .returning();
    if (!row) throw new Error("fixture failed");
    return row;
  };
  const a = await mk("A", "2026-12-10T10:00:00Z", "2026-12-01T10:00:00Z", null, "lowest");
  const b = await mk("B", "2026-12-09T10:00:00Z", "2026-12-05T10:00:00Z", "2026-12-20", "medium");
  const c = await mk("C", "2026-12-08T10:00:00Z", "2026-12-03T10:00:00Z", "2026-12-15", "highest");
  const d = await mk("D", "2026-12-07T10:00:00Z", "2026-12-04T10:00:00Z", null, "high");
  const e = await mk("E", "2026-12-06T10:00:00Z", "2026-12-02T10:00:00Z", "2026-12-25", "low");
  return { owner, workspace, project, ownerCtx, a, b, c, d, e };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("listTicketsPage (A2b)", () => {
  it("pages updated/created in stable order with no duplicates or gaps", async () => {
    const s = await setup();
    const pageOf = async (sort: "updated" | "created", cursor?: string) =>
      listTicketsPage(s.ownerCtx, s.workspace.id, "ENG", { sort, cursor, limit: 2 });

    const u1 = await pageOf("updated");
    expect(u1.items.map((i) => i.id)).toEqual([s.a.id, s.b.id]);
    expect(u1.nextCursor).toBeTruthy();
    const u2 = await pageOf("updated", u1.nextCursor ?? undefined);
    expect(u2.items.map((i) => i.id)).toEqual([s.c.id, s.d.id]);
    const u3 = await pageOf("updated", u2.nextCursor ?? undefined);
    expect(u3.items.map((i) => i.id)).toEqual([s.e.id]);
    expect(u3.nextCursor).toBeNull();

    const c1 = await pageOf("created");
    expect(c1.items.map((i) => i.id)).toEqual([s.b.id, s.d.id]);
    const c2 = await pageOf("created", c1.nextCursor ?? undefined);
    expect(c2.items.map((i) => i.id)).toEqual([s.c.id, s.e.id]);
    const c3 = await pageOf("created", c2.nextCursor ?? undefined);
    expect(c3.items.map((i) => i.id)).toEqual([s.a.id]);
  });

  it("orders by due date with nulls last and by priority", async () => {
    const s = await setup();
    const due = await listTicketsPage(s.ownerCtx, s.workspace.id, "ENG", { sort: "due", limit: 10 });
    // c(15th) < b(20th) < e(25th), then undated a/d newest-first.
    expect(due.items.map((i) => i.id)).toEqual([s.c.id, s.b.id, s.e.id, s.a.id, s.d.id]);

    const duePage1 = await listTicketsPage(s.ownerCtx, s.workspace.id, "ENG", { sort: "due", limit: 3 });
    const duePage2 = await listTicketsPage(s.ownerCtx, s.workspace.id, "ENG", {
      sort: "due",
      limit: 3,
      cursor: duePage1.nextCursor ?? undefined,
    });
    expect(duePage2.items.map((i) => i.id)).toEqual([s.a.id, s.d.id]);

    const prio = await listTicketsPage(s.ownerCtx, s.workspace.id, "ENG", { sort: "priority", limit: 10 });
    expect(prio.items.map((i) => i.id)).toEqual([s.c.id, s.d.id, s.b.id, s.e.id, s.a.id]);
  });

  it("rejects tampered cursors and outsiders", async () => {
    const s = await setup();
    await expect(listTicketsPage(s.ownerCtx, s.workspace.id, "ENG", { sort: "updated", cursor: "garbage!!" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const outsider = await createUser({ name: "Outsider" });
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listTicketsPage(outsiderCtx, s.workspace.id, "ENG", { sort: "updated" })).rejects.toThrow("Not found");
  });
});

describe("pagination with identical microsecond timestamps", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it.each(["updated", "created"] as const)("pages every row exactly once when many rows share one %s instant", async (sort) => {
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
    // One transaction's now() gives every imported row the same microsecond instant.
    const instant = sql`'2026-12-10T10:00:00.123456Z'::timestamptz`;
    const ids: string[] = [];
    for (let n = 1; n <= 7; n += 1) {
      const [row] = await db
        .insert(I)
        .values({
          projectId: project.id,
          number: n,
          typeId: type.id,
          title: `T${n}`,
          statusId: status.id,
          reporterId: owner.id,
          rank: `a${n}`,
          createdAt: instant as never,
          updatedAt: instant as never,
        })
        .returning();
      if (!row) throw new Error("fixture failed");
      ids.push(row.id);
    }

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 10; guard += 1) {
      const page = await listTicketsPage(ctx, workspace.id, "ENG", { sort, limit: 3, cursor });
      seen.push(...page.items.map((item) => item.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect([...seen].sort()).toEqual([...ids].sort());
  });
});
