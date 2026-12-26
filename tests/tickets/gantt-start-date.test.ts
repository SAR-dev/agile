import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx, ProjectRole } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { rescheduleTicket } from "@/lib/tickets/reschedule";
import { update } from "@/lib/tickets/update";
import { ensureDefaultStatuses } from "@/lib/workspaces/statuses";
import { ensureDefaultTypes } from "@/lib/workspaces/ticket-types";
import { resetTestDb } from "../factories/test-db";
import { createTicketLink } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  await ensureDefaultTypes(workspace.id);
  await ensureDefaultStatuses(workspace.id);
  const ctxFor = (userId: string, role: "owner" | "member", projectRole?: ProjectRole): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: projectRole ? new Map([[project.id, projectRole]]) : new Map(),
    restrictedProjects: projectRole ? new Set([project.id]) : new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    viewerCtx: ctxFor(member.id, "member", "viewer"),
    ctxFor,
  };
}

type S = Awaited<ReturnType<typeof setup>>;

async function dated(s: S, title: string, startDate: string, dueDate: string) {
  return create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title, type: "task", startDate, dueDate });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("ticket start dates", () => {
  it("persists startDate on create and exposes it on the detail", async () => {
    const s = await setup();
    const created = await dated(s, "Planned", "2026-02-01", "2026-02-10");
    expect(created.startDate).toBe("2026-02-01");
    expect(created.dueDate).toBe("2026-02-10");
    expect((await getByKey(s.ownerCtx, s.workspace.id, created.key)).startDate).toBe("2026-02-01");
  });

  it("refuses a start date after the due date on create", async () => {
    const s = await setup();
    const failure = await dated(s, "Backwards", "2026-02-11", "2026-02-10").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ValidationError);
    if (failure instanceof ValidationError) expect(failure.fields).toMatchObject({ startDate: "start_after_due" });
  });

  it("judges start ≤ due on merged values during update and records the change", async () => {
    const s = await setup();
    const ticket = await dated(s, "Movable", "2026-02-01", "2026-02-10");

    // Moving only the start past the stored due date is refused.
    await expect(update(s.ownerCtx, s.workspace.id, ticket.key, { startDate: "2026-02-11" })).rejects.toBeInstanceOf(ValidationError);
    // Moving only the due date before the stored start is refused too.
    await expect(update(s.ownerCtx, s.workspace.id, ticket.key, { dueDate: "2026-01-31" })).rejects.toBeInstanceOf(ValidationError);

    const moved = await update(s.ownerCtx, s.workspace.id, ticket.key, { startDate: "2026-02-05" });
    expect(moved.startDate).toBe("2026-02-05");
    const event = moved.events.find((entry) => entry.type === "field_changed" && entry.payload.field === "startDate");
    expect(event?.payload).toMatchObject({ field: "startDate", from: "2026-02-01", to: "2026-02-05" });
  });

  it("enforces start ≤ due in the database CHECK constraint", async () => {
    const s = await setup();
    const ticket = await dated(s, "Checked", "2026-02-01", "2026-02-10");
    await expect(db.execute(sql`update "tickets" set "start_date" = '2026-02-11' where "id" = ${ticket.id}`)).rejects.toThrow();
    expect((await getByKey(s.ownerCtx, s.workspace.id, ticket.key)).startDate).toBe("2026-02-01");
  });
});

describe("rescheduleTicket", () => {
  async function chain(s: S) {
    const a = await dated(s, "A", "2026-01-05", "2026-01-09");
    const b = await dated(s, "B", "2026-01-09", "2026-01-13");
    const c = await dated(s, "C", "2026-01-13", "2026-01-20");
    await createTicketLink({ sourceId: a.id, targetId: b.id, type: "blocks", createdBy: s.owner.id });
    await createTicketLink({ sourceId: b.id, targetId: c.id, type: "blocks", createdBy: s.owner.id });
    return { a, b, c };
  }

  it("shifts transitive successors by the same delta and writes field events", async () => {
    const s = await setup();
    const { a, b, c } = await chain(s);

    const result = await rescheduleTicket(s.memberCtx, s.workspace.id, a.key, {
      startDate: "2026-01-12",
      dueDate: "2026-01-16",
      expectedUpdatedAt: a.updatedAt,
      successorExpectedUpdatedAt: { [b.key]: b.updatedAt, [c.key]: c.updatedAt },
    });
    expect(result.shiftedKeys).toHaveLength(2);
    expect(result.shiftedKeys).toEqual(expect.arrayContaining([b.key, c.key]));

    const aAfter = await getByKey(s.ownerCtx, s.workspace.id, a.key);
    const bAfter = await getByKey(s.ownerCtx, s.workspace.id, b.key);
    const cAfter = await getByKey(s.ownerCtx, s.workspace.id, c.key);
    expect([aAfter.startDate, aAfter.dueDate]).toEqual(["2026-01-12", "2026-01-16"]);
    expect([bAfter.startDate, bAfter.dueDate]).toEqual(["2026-01-16", "2026-01-20"]);
    expect([cAfter.startDate, cAfter.dueDate]).toEqual(["2026-01-20", "2026-01-27"]);
    expect(bAfter.events.some((entry) => entry.type === "field_changed" && entry.payload.field === "startDate")).toBe(true);
    expect(bAfter.events.some((entry) => entry.type === "field_changed" && entry.payload.field === "dueDate")).toBe(true);
  });

  it("rolls the whole move back when a successor marker is stale", async () => {
    const s = await setup();
    const { a, b, c } = await chain(s);
    // Touch B after the client loaded it, so the client's marker is stale.
    await update(s.ownerCtx, s.workspace.id, b.key, { title: "B edited elsewhere" });

    await expect(
      rescheduleTicket(s.ownerCtx, s.workspace.id, a.key, {
        startDate: "2026-01-12",
        dueDate: "2026-01-16",
        expectedUpdatedAt: a.updatedAt,
        successorExpectedUpdatedAt: { [b.key]: b.updatedAt, [c.key]: c.updatedAt },
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    const aAfter = await getByKey(s.ownerCtx, s.workspace.id, a.key);
    expect([aAfter.startDate, aAfter.dueDate]).toEqual(["2026-01-05", "2026-01-09"]);
  });

  it("rejects a stale marker on the moved ticket itself", async () => {
    const s = await setup();
    const { a } = await chain(s);
    await expect(
      rescheduleTicket(s.ownerCtx, s.workspace.id, a.key, {
        startDate: "2026-01-06",
        dueDate: "2026-01-10",
        expectedUpdatedAt: "2000-01-01T00:00:00.000Z",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("refuses viewers and outsiders, and writes nothing", async () => {
    const s = await setup();
    const { a, b } = await chain(s);
    await expect(
      rescheduleTicket(s.viewerCtx, s.workspace.id, a.key, {
        startDate: "2026-01-12",
        dueDate: "2026-01-16",
        expectedUpdatedAt: a.updatedAt,
        successorExpectedUpdatedAt: { [b.key]: b.updatedAt },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(
      rescheduleTicket(outsiderCtx, s.workspace.id, a.key, {
        startDate: "2026-01-12",
        dueDate: "2026-01-16",
        expectedUpdatedAt: a.updatedAt,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await getByKey(s.ownerCtx, s.workspace.id, a.key)).startDate).toBe("2026-01-05");
  });

  it("validates the proposed span before writing", async () => {
    const s = await setup();
    const { a } = await chain(s);
    await expect(
      rescheduleTicket(s.ownerCtx, s.workspace.id, a.key, {
        startDate: "2026-01-17",
        dueDate: "2026-01-16",
        expectedUpdatedAt: a.updatedAt,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("terminates on cyclic blocks links", async () => {
    const s = await setup();
    // A 2-cycle is impossible: the DB forbids opposite blocks pairs. Use A→B→C→A.
    const a = await dated(s, "Cycle A", "2026-01-05", "2026-01-09");
    const b = await dated(s, "Cycle B", "2026-01-09", "2026-01-13");
    const c = await dated(s, "Cycle C", "2026-01-13", "2026-01-17");
    await createTicketLink({ sourceId: a.id, targetId: b.id, type: "blocks", createdBy: s.owner.id });
    await createTicketLink({ sourceId: b.id, targetId: c.id, type: "blocks", createdBy: s.owner.id });
    await createTicketLink({ sourceId: c.id, targetId: a.id, type: "blocks", createdBy: s.owner.id });

    const result = await rescheduleTicket(s.ownerCtx, s.workspace.id, a.key, {
      startDate: "2026-01-12",
      dueDate: "2026-01-16",
      expectedUpdatedAt: a.updatedAt,
      successorExpectedUpdatedAt: { [b.key]: b.updatedAt, [c.key]: c.updatedAt },
    });
    expect([...result.shiftedKeys].sort()).toEqual([b.key, c.key].sort());
    const bAfter = await getByKey(s.ownerCtx, s.workspace.id, b.key);
    expect([bAfter.startDate, bAfter.dueDate]).toEqual(["2026-01-16", "2026-01-20"]);
    const cAfter = await getByKey(s.ownerCtx, s.workspace.id, c.key);
    expect([cAfter.startDate, cAfter.dueDate]).toEqual(["2026-01-20", "2026-01-24"]);
  });
});
