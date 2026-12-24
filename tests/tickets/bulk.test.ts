import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bulkUpdateTicketsAction } from "@/app/actions/tickets";
import { db } from "@/db/index";
import { projectFields } from "@/db/schema/projects";
import { sprintTicketHistory } from "@/db/schema/sprints";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { bulkUpdateTickets } from "@/lib/tickets/bulk";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import { resetTestDb } from "../factories/test-db";
import { createLabel, createSprint, createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherProject = await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ownerCtx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  const memberCtx: Ctx = {
    userId: member.id,
    memberships: new Map([[workspace.id, "member"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
  return { owner, member, workspace, project, otherProject, ownerCtx, memberCtx };
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

const keyOf = (projectKey: string, number: number) => `${projectKey}-${number}`;

describe("bulkUpdateTickets (A5)", () => {
  it("applies status, priority, assignee, sprint, labels, due date and custom fields per ticket", async () => {
    const s = await setup();
    const sprint = await createSprint({ projectId: s.project.id, name: "Sprint bulk" });
    const label = await createLabel({ projectId: s.project.id, name: "bulk-label" });
    const [field] = await db
      .insert(projectFields)
      .values({ projectId: s.project.id, key: "severity", label: "Severity", kind: "text" })
      .returning();
    if (!field) throw new Error("field fixture failed");
    const one = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "One" });
    const two = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Two" });
    const keys = [keyOf("ENG", one.number), keyOf("ENG", two.number)];

    const results = await bulkUpdateTickets(s.ownerCtx, s.workspace.id, "ENG", keys, {
      status: "in_progress",
      priority: "highest",
      assigneeId: s.member.id,
      sprintId: sprint.id,
      dueDate: "2026-12-20",
      labelIds: [label.id],
      customFields: { [field.id]: "blocker" },
    });
    expect(results).toEqual([
      { key: keys[0], status: "success", message: "applied" },
      { key: keys[1], status: "success", message: "applied" },
    ]);

    const after = await getByKey(s.ownerCtx, s.workspace.id, keys[0] ?? "");
    expect(after).toMatchObject({ status: "in_progress", priority: "highest", dueDate: "2026-12-20" });
    expect(after.assignee?.id).toBe(s.member.id);
    expect(after.sprintId).toBe(sprint.id);
    expect(after.labels.map((entry) => entry.id)).toEqual([label.id]);
    expect(after.customFields[field.id]).toBe("blocker");

    // Sprint membership went through history, like a manual move.
    const history = await db.select().from(sprintTicketHistory).where(eq(sprintTicketHistory.sprintId, sprint.id));
    expect(history.map((row) => row.ticketId).sort()).toEqual([one.id, two.id].sort());
    expect(history.every((row) => row.removedAt === null)).toBe(true);
  });

  it("reports per-ticket failures without aborting the batch", async () => {
    const s = await setup();
    const valid = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Valid" });
    const foreign = await createTicket({ projectId: s.otherProject.id, reporterId: s.owner.id, title: "Foreign" });
    const keys = [keyOf("ENG", valid.number), "ENG-9999", keyOf("OPS", foreign.number), keyOf("ENG", valid.number)];

    const results = await bulkUpdateTickets(s.ownerCtx, s.workspace.id, "ENG", keys, { priority: "low" });
    expect(results).toEqual([
      { key: keys[0], status: "success", message: "applied" },
      { key: "ENG-9999", status: "failed", message: "not_found" },
      { key: keys[2], status: "failed", message: "wrong_project" },
      { key: keys[0], status: "failed", message: "duplicate" },
    ]);
    expect((await getByKey(s.ownerCtx, s.workspace.id, keys[0] ?? "")).priority).toBe("low");
  });

  it("rejects empty changes and outsiders, and writes nothing", async () => {
    const s = await setup();
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Guarded" });
    await expect(bulkUpdateTickets(s.ownerCtx, s.workspace.id, "ENG", [keyOf("ENG", ticket.number)], {})).rejects.toThrow(/at least one/i);

    const outsider = await createUser({ name: "Outsider" });
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(bulkUpdateTickets(outsiderCtx, s.workspace.id, "ENG", [keyOf("ENG", ticket.number)], { priority: "low" })).rejects.toThrow(
      "Not found",
    );
    expect((await getByKey(s.ownerCtx, s.workspace.id, keyOf("ENG", ticket.number))).priority).not.toBe("low");
  });

  it("works through the server action with a signed-in member", async () => {
    const s = await setup();
    state.jar.set(SESSION_COOKIE, (await createSession(s.member.id)).token);
    const ticket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Actioned" });

    const result = await bulkUpdateTicketsAction({
      workspaceId: s.workspace.id,
      projectKey: "ENG",
      keys: [keyOf("ENG", ticket.number)],
      change: { status: "done" },
    });
    expect(result.ok ? result.data : result.error).toEqual([{ key: keyOf("ENG", ticket.number), status: "success", message: "applied" }]);
    expect((await listTickets(s.memberCtx, s.workspace.id, "ENG")).find((row) => row.id === ticket.id)?.category).toBe("done");

    const unauthenticated = await bulkUpdateTicketsAction({
      workspaceId: s.workspace.id,
      projectKey: "ENG",
      keys: [keyOf("ENG", ticket.number)],
      change: {},
    });
    expect(unauthenticated.ok ? null : unauthenticated.error.code).toBe("validation");
  });
});
