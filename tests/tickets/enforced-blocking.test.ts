import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { type Ctx, can, type ProjectRole } from "@/lib/permissions/can";
import { create } from "@/lib/tickets/create";
import { getByKey } from "@/lib/tickets/read-model";
import { archive, setStatus, update } from "@/lib/tickets/update";
import { createStatus, ensureDefaultStatuses } from "@/lib/workspaces/statuses";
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
  const lead = await createUser({ name: "Lead" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: lead.id, role: "member" });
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
    lead,
    workspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    leadCtx: ctxFor(lead.id, "member", "lead"),
    memberOnRestrictedCtx: ctxFor(member.id, "member", "member"),
    viewerOnRestrictedCtx: ctxFor(member.id, "member", "viewer"),
    ctxFor,
  };
}

/** An ticket plus one open blocker (`blocker` blocks the returned ticket). */
async function blockedTicket(s: Awaited<ReturnType<typeof setup>>) {
  const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Blocked ticket", type: "task" });
  const blocker = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Open blocker", type: "task" });
  await createTicketLink({ sourceId: blocker.id, targetId: ticket.id, type: "blocks", createdBy: s.owner.id });
  return { ticket, blocker };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("enforced blocking", () => {
  it("refuses a Done move while blockers are open and leaves the ticket unchanged", async () => {
    const s = await setup();
    const { ticket, blocker } = await blockedTicket(s);

    const failure = await update(s.memberCtx, s.workspace.id, ticket.key, { status: "done" }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ValidationError);
    if (failure instanceof ValidationError) {
      expect(failure.fields).toMatchObject({ status: "blocked_by_open_tickets" });
      expect(failure.message).toContain(blocker.key);
      expect(failure.message).toContain("Open blocker");
    }
    expect((await getByKey(s.ownerCtx, s.workspace.id, ticket.key)).status).toBe("todo");

    // Non-Done targets are unaffected, and setStatus refuses the same way.
    expect((await update(s.memberCtx, s.workspace.id, ticket.key, { status: "in_progress" })).status).toBe("in_progress");
    await expect(setStatus(s.memberCtx, s.workspace.id, ticket.key, "done")).rejects.toBeInstanceOf(ValidationError);
  });

  it("lets an owner hand-confirm past open blockers and records the override", async () => {
    const s = await setup();
    const { ticket, blocker } = await blockedTicket(s);

    const done = await update(s.ownerCtx, s.workspace.id, ticket.key, { status: "done", confirmBlocked: true });
    expect(done.status).toBe("done");
    const event = done.events.find((entry) => entry.type === "status_changed");
    expect(event?.payload).toMatchObject({ blockedOverride: true, blockerKeys: [blocker.key] });
  });

  it("rejects hand-confirmation from plain members, even when explicitly requested", async () => {
    const s = await setup();
    const { ticket } = await blockedTicket(s);

    await expect(update(s.memberCtx, s.workspace.id, ticket.key, { status: "done", confirmBlocked: true })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect((await getByKey(s.ownerCtx, s.workspace.id, ticket.key)).status).toBe("todo");
  });

  it("lets a project lead override on a restricted project, but not a plain project member", async () => {
    const s = await setup();
    const { ticket } = await blockedTicket(s);

    await expect(
      update(s.memberOnRestrictedCtx, s.workspace.id, ticket.key, { status: "done", confirmBlocked: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const done = await setStatus(s.leadCtx, s.workspace.id, ticket.key, "done", { confirmBlocked: true });
    expect(done.status).toBe("done");
  });

  it("ignores blockers that are done or deleted", async () => {
    const s = await setup();
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Free ticket", type: "task" });
    const doneBlocker = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Done blocker",
      type: "task",
      status: "done",
    });
    const deletedBlocker = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Deleted blocker",
      type: "task",
    });
    await createTicketLink({ sourceId: doneBlocker.id, targetId: ticket.id, type: "blocks", createdBy: s.owner.id });
    await createTicketLink({ sourceId: deletedBlocker.id, targetId: ticket.id, type: "blocks", createdBy: s.owner.id });
    await archive(s.ownerCtx, s.workspace.id, deletedBlocker.key);

    expect((await update(s.memberCtx, s.workspace.id, ticket.key, { status: "done" })).status).toBe("done");
  });

  it("still allows done -> done moves while blockers are open", async () => {
    const s = await setup();
    const released = await createStatus(s.ownerCtx, s.workspace.id, { name: "Released", category: "done", color: "done" });
    const ticket = await create(s.ownerCtx, s.workspace.id, {
      projectKey: "ENG",
      title: "Already done",
      type: "task",
      status: "done",
    });
    const blocker = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Late blocker", type: "task" });
    await createTicketLink({ sourceId: blocker.id, targetId: ticket.id, type: "blocks", createdBy: s.owner.id });

    expect((await update(s.memberCtx, s.workspace.id, ticket.key, { status: released.key })).status).toBe(released.key);
  });

  it("hides the ticket from outsiders instead of revealing the blocking rule", async () => {
    const s = await setup();
    const { ticket } = await blockedTicket(s);
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(update(outsiderCtx, s.workspace.id, ticket.key, { status: "done", confirmBlocked: true })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("never names blockers in restricted projects the caller cannot view, but still refuses", async () => {
    const s = await setup();
    const ops = await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    const { ticket } = await blockedTicket(s);
    const hiddenBlocker = await create(s.ownerCtx, s.workspace.id, { projectKey: "OPS", title: "Secret blocker", type: "task" });
    await createTicketLink({ sourceId: hiddenBlocker.id, targetId: ticket.id, type: "blocks", createdBy: s.owner.id });

    // Member on a ctx whose caches mark OPS restricted and do not list them there.
    const restrictedCtx: Ctx = { ...s.memberCtx, restrictedProjects: new Set([ops.id]) };
    const failure = await update(restrictedCtx, s.workspace.id, ticket.key, { status: "done" }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ValidationError);
    if (failure instanceof ValidationError) {
      expect(failure.fields).toMatchObject({ status: "blocked_by_open_tickets" });
      expect(failure.message).not.toContain("Secret blocker");
      expect(failure.message).not.toContain(hiddenBlocker.key);
      // The visible ENG blocker is still named.
      expect(failure.message).toContain("(Open blocker)");
    }

    // The owner (implicit lead everywhere) sees both blockers named.
    const ownerFailure = await update(s.ownerCtx, s.workspace.id, ticket.key, { status: "done" }).catch((error: unknown) => error);
    expect(ownerFailure).toBeInstanceOf(ValidationError);
    if (ownerFailure instanceof ValidationError) {
      expect(ownerFailure.message).toContain("Secret blocker");
    }
  });

  it("records an empty visible blocker list when every blocker is hidden from a lead", async () => {
    const s = await setup();
    const ops = await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    const ticket = await create(s.ownerCtx, s.workspace.id, { projectKey: "ENG", title: "Lead blocked ticket", type: "task" });
    const hiddenBlocker = await create(s.ownerCtx, s.workspace.id, { projectKey: "OPS", title: "Hidden blocker", type: "task" });
    await createTicketLink({ sourceId: hiddenBlocker.id, targetId: ticket.id, type: "blocks", createdBy: s.owner.id });

    const leadCtx: Ctx = {
      ...s.leadCtx,
      restrictedProjects: new Set([s.project.id, ops.id]),
    };
    const done = await update(leadCtx, s.workspace.id, ticket.key, { status: "done", confirmBlocked: true });
    expect(done.status).toBe("done");
    const event = done.events.find((entry) => entry.type === "status_changed");
    expect(event?.payload).toMatchObject({ blockedOverride: true, blockerKeys: [] });
  });

  it("gates ticket:overrideBlocked on leads/owners and a write scope", async () => {
    const s = await setup();
    const resource = { workspaceId: s.workspace.id, projectId: s.project.id };
    expect(can(s.ownerCtx, "ticket:overrideBlocked", resource)).toBe(true);
    expect(can(s.leadCtx, "ticket:overrideBlocked", resource)).toBe(true);
    expect(can(s.memberOnRestrictedCtx, "ticket:overrideBlocked", resource)).toBe(false);
    expect(can(s.viewerOnRestrictedCtx, "ticket:overrideBlocked", resource)).toBe(false);
    // Unrestricted members are project members, not leads.
    expect(can(s.memberCtx, "ticket:overrideBlocked", resource)).toBe(false);
    // A read-scoped API token can never override, even for a lead.
    const readTokenCtx: Ctx = { ...s.leadCtx, apiTokenId: crypto.randomUUID(), apiScopes: ["read"] };
    expect(can(readTokenCtx, "ticket:overrideBlocked", resource)).toBe(false);
    const writeTokenCtx: Ctx = { ...s.leadCtx, apiTokenId: crypto.randomUUID(), apiScopes: ["write"] };
    expect(can(writeTokenCtx, "ticket:overrideBlocked", resource)).toBe(true);
  });
});
