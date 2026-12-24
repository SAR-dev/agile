import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTicketLinkAction } from "@/app/actions/tickets";
import { db } from "@/db/index";
import { ticketLinks } from "@/db/schema/tickets";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { linkTicket, unlinkTicket } from "@/lib/tickets/links";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import { setStatus } from "@/lib/tickets/update";
import { formatTicketKey } from "@/lib/utils";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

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

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const outsider = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const secondProject = await createProject({ workspaceId: workspace.id, key: "OPS" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });
  const ctx = (user: typeof owner, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  return {
    owner,
    member,
    workspace,
    project,
    secondProject,
    otherProject,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    key: (projectKey: string, ticket: { number: number }) => formatTicketKey(projectKey, ticket.number),
  };
}

async function linkCount(): Promise<number> {
  const rows = await db.select({ count: sql<number>`count(*)::int` }).from(ticketLinks);
  return rows[0]?.count ?? 0;
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("ticket links", () => {
  it("links tickets; both sides see the correct inverse labels and events", async () => {
    const { workspace, project, memberCtx, key } = await setup();
    const blocker = await createTicket({ projectId: project.id });
    const blocked = await createTicket({ projectId: project.id });
    const result = await linkTicket(memberCtx, workspace.id, key(project.key, blocker), key(project.key, blocked), "blocks");
    expect(result.linked[0]?.type).toBe("blocks");
    expect(result.linked[0]?.ticket.key).toBe(key(project.key, blocked));
    const other = await getByKey(memberCtx, workspace.id, key(project.key, blocked));
    expect(other.linked[0]?.type).toBe("is blocked by");
    expect(other.linked[0]?.ticket.key).toBe(key(project.key, blocker));
    expect(other.blocked).toBe(true);
    expect(result.events.map((event) => event.type)).toContain("link_added");
    expect(other.events.map((event) => event.type)).toContain("link_added");
  });

  it("rejects self links, duplicates and opposite pairs", async () => {
    const { workspace, project, ownerCtx, key } = await setup();
    const ticket = await createTicket({ projectId: project.id });
    const other = await createTicket({ projectId: project.id });
    const selfKey = key(project.key, ticket);
    await expect(linkTicket(ownerCtx, workspace.id, selfKey, selfKey, "relates to")).rejects.toThrow(ValidationError);
    await expect(linkTicket(ownerCtx, workspace.id, selfKey, key(project.key, other), "blocks")).resolves.toBeDefined();
    await expect(linkTicket(ownerCtx, workspace.id, selfKey, key(project.key, other), "blocks")).rejects.toThrow(ValidationError);
    await expect(linkTicket(ownerCtx, workspace.id, selfKey, key(project.key, other), "is blocked by")).rejects.toThrow(ValidationError);
    await expect(linkTicket(ownerCtx, workspace.id, selfKey, key(project.key, other), "relates to")).resolves.toBeDefined();
    await expect(linkTicket(ownerCtx, workspace.id, selfKey, key(project.key, other), "relates to")).rejects.toThrow(ValidationError);
    expect(await linkCount()).toBe(2);
  });

  it("allows cross-project links within a workspace and rejects other workspaces", async () => {
    const { workspace, project, secondProject, otherProject, ownerCtx, key } = await setup();
    const ticket = await createTicket({ projectId: project.id });
    const cross = await createTicket({ projectId: secondProject.id });
    const foreign = await createTicket({ projectId: otherProject.id });
    await expect(
      linkTicket(ownerCtx, workspace.id, key(project.key, ticket), key(secondProject.key, cross), "duplicates"),
    ).resolves.toBeDefined();
    const detail = await getByKey(ownerCtx, workspace.id, key(project.key, ticket));
    expect(detail.linked[0]?.type).toBe("duplicates");
    expect(detail.linked[0]?.ticket.projectKey).toBe(secondProject.key);
    const crossDetail = await getByKey(ownerCtx, workspace.id, key(secondProject.key, cross));
    expect(crossDetail.linked[0]?.type).toBe("is duplicated by");
    await expect(
      linkTicket(ownerCtx, workspace.id, key(project.key, ticket), key(otherProject.key, foreign), "relates to"),
    ).rejects.toThrow(NotFoundError);
  });

  it("clears the blocked flag when the blocker is resolved", async () => {
    const { workspace, project, ownerCtx, key } = await setup();
    const blocker = await createTicket({ projectId: project.id });
    const blocked = await createTicket({ projectId: project.id });
    await linkTicket(ownerCtx, workspace.id, key(project.key, blocker), key(project.key, blocked), "blocks");
    const list = async () => (await listTickets(ownerCtx, workspace.id, project.key)).find((row) => row.id === blocked.id);
    expect((await list())?.blocked).toBe(true);
    await setStatus(ownerCtx, workspace.id, key(project.key, blocker), "done");
    expect((await list())?.blocked).toBe(false);
    expect((await getByKey(ownerCtx, workspace.id, key(project.key, blocked))).blocked).toBe(false);
  });

  it("unlinks tickets, records events and rejects unknown links", async () => {
    const { workspace, project, ownerCtx, key } = await setup();
    const ticket = await createTicket({ projectId: project.id });
    const other = await createTicket({ projectId: project.id });
    const selfKey = key(project.key, ticket);
    await linkTicket(ownerCtx, workspace.id, selfKey, key(project.key, other), "blocks");
    const result = await unlinkTicket(ownerCtx, workspace.id, selfKey, other.id, "blocks");
    expect(result.linked).toHaveLength(0);
    expect(result.events.map((event) => event.type)).toContain("link_removed");
    expect((await getByKey(ownerCtx, workspace.id, key(project.key, other))).linked).toHaveLength(0);
    await expect(unlinkTicket(ownerCtx, workspace.id, selfKey, other.id, "blocks")).rejects.toThrow(NotFoundError);
    // Relates links can be stored from either side; either wording removes it.
    await linkTicket(ownerCtx, workspace.id, selfKey, key(project.key, other), "relates to");
    await expect(unlinkTicket(ownerCtx, workspace.id, key(project.key, other), ticket.id, "relates to")).resolves.toBeDefined();
    expect(await linkCount()).toBe(0);
  });

  it("rejects an unauthenticated action without writing", async () => {
    const { workspace } = await setup();
    const result = await createTicketLinkAction({
      workspaceId: workspace.id,
      key: "ENG-1",
      targetKey: "ENG-2",
      relation: "blocks",
    });
    expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    expect(await linkCount()).toBe(0);
  });
});
