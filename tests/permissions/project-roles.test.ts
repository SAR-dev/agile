import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { archiveProjectAction, restoreProjectAction, updateProjectSettingsAction } from "@/app/actions/projects";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { projects } from "@/db/schema/projects";
import { downloadUrl } from "@/lib/attachments/download";
import { listForTicket as listTicketAttachments } from "@/lib/attachments/list";
import { create as createComment } from "@/lib/comments/mutations";
import { listForTicket as listComments } from "@/lib/comments/read-model";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, can } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { projectForAccessRequest } from "@/lib/projects/access-requests";
import { listProjectMembers, setProjectMember } from "@/lib/projects/members";
import * as projectService from "@/lib/projects/service";
import { create } from "@/lib/tickets/create";
import { linkTicket, searchTickets } from "@/lib/tickets/links";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const actor = vi.hoisted(() => ({ ctx: null as unknown }));
vi.mock("@/lib/permissions/ctx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/permissions/ctx")>()),
  getCtx: async () => actor.ctx,
}));

const WS = "ws-1";
const PROJECT = "proj-1";

function handCtx(userId: string, role: "owner" | "member", projectRoles?: Map<string, "lead" | "member" | "viewer">): Ctx {
  return {
    userId,
    memberships: new Map([[WS, role]]),
    systemRole: "user",
    projectRoles: projectRoles ?? new Map(),
    restrictedProjects: new Set(projectRoles ? [PROJECT] : []),
  };
}

describe("can() per-project roles (pure)", () => {
  const resource = { workspaceId: WS, projectId: PROJECT };

  it("keeps unrestricted projects on legacy workspace semantics", () => {
    const member = handCtx("member", "member");
    expect(can(member, "ticket:create", resource)).toBe(true);
    expect(can(member, "project:update", resource)).toBe(false);
    expect(can(member, "project:members", resource)).toBe(false);
  });

  it("workspace owners are implicit leads everywhere", () => {
    const owner = handCtx("owner", "owner", new Map());
    expect(can(owner, "project:update", resource)).toBe(true);
    expect(can(owner, "project:members", resource)).toBe(true);
    expect(can(owner, "ticket:create", resource)).toBe(true);
  });

  it("viewers can read but not mutate on restricted projects", () => {
    const viewer = handCtx("viewer", "member", new Map([[PROJECT, "viewer"]]));
    expect(can(viewer, "project:view", resource)).toBe(true);
    expect(can(viewer, "ticket:view", resource)).toBe(true);
    expect(can(viewer, "ticket:create", resource)).toBe(false);
    expect(can(viewer, "ticket:edit", resource)).toBe(false);
    expect(can(viewer, "project:update", resource)).toBe(false);
  });

  it("project members can work but not administer; leads administer the project", () => {
    const member = handCtx("member", "member", new Map([[PROJECT, "member"]]));
    expect(can(member, "ticket:create", resource)).toBe(true);
    expect(can(member, "project:update", resource)).toBe(false);
    expect(can(member, "project:members", resource)).toBe(false);
    expect(can(member, "workspace:manage", resource)).toBe(false);

    const lead = handCtx("lead", "member", new Map([[PROJECT, "lead"]]));
    expect(can(lead, "project:update", resource)).toBe(true);
    expect(can(lead, "project:archive", resource)).toBe(true);
    expect(can(lead, "project:members", resource)).toBe(true);
    expect(can(lead, "workspace:manage", resource)).toBe(false);
  });

  it("unlisted members have no access to restricted projects and assertCan hides them", () => {
    const outsider = handCtx("outsider", "member", new Map());
    outsider.restrictedProjects = new Set([PROJECT]);
    expect(can(outsider, "project:view", resource)).toBe(false);
    expect(() => assertCan(outsider, "project:view", resource)).toThrow(NotFoundError);
    expect(() => assertCan(outsider, "ticket:create", resource)).toThrow(NotFoundError);
  });

  it("listed members still get Forbidden (not NotFound) for role failures", () => {
    const viewer = handCtx("viewer", "member", new Map([[PROJECT, "viewer"]]));
    expect(() => assertCan(viewer, "ticket:create", resource)).toThrow(ForbiddenError);
  });
});

async function restrict(workspaceId: string, key: string) {
  await db
    .update(projects)
    .set({ restricted: true })
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, key)));
}

describe("project membership restriction (integration)", () => {
  async function setup() {
    const owner = await createUser();
    const memberA = await createUser();
    const memberB = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    await createMembership({ workspaceId: workspace.id, userId: memberA.id, role: "member" });
    await createMembership({ workspaceId: workspace.id, userId: memberB.id, role: "member" });
    const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
    return { owner, memberA, memberB, workspace, project };
  }

  beforeEach(async () => {
    await resetTestDb();
  });

  it("restricts access to listed users once the project is restricted; owners keep lead", async () => {
    const s = await setup();
    const ownerCtx = await loadCtxForUser(s.owner.id);
    const ctxB = await loadCtxForUser(s.memberB.id);

    // Unrestricted: everyone in.
    expect((await projectService.listForWorkspace(ctxB, s.workspace.id)).map((p) => p.key)).toContain("ENG");

    await setProjectMember(ownerCtx, s.workspace.id, "ENG", { userId: s.memberA.id, role: "viewer" });
    await restrict(s.workspace.id, "ENG");

    const ctxB2 = await loadCtxForUser(s.memberB.id);
    const ctxA2 = await loadCtxForUser(s.memberA.id);
    await expect(projectService.getScoped(ctxB2, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
    expect((await projectService.listForWorkspace(ctxB2, s.workspace.id)).map((p) => p.key)).not.toContain("ENG");
    expect(await listTickets(ctxB2, s.workspace.id)).toEqual([]);

    // Viewer can read but not create.
    const visible = await create(ctxA2, s.workspace.id, { title: "Nope", projectKey: "ENG", type: "task" }).catch(
      (error: unknown) => error,
    );
    expect(visible).toBeInstanceOf(ForbiddenError);
    await expect(projectService.getScoped(ctxA2, s.workspace.id, "ENG")).resolves.toMatchObject({ key: "ENG" });

    // Promote A to lead: A can now manage members and settings.
    await setProjectMember(ownerCtx, s.workspace.id, "ENG", { userId: s.memberA.id, role: "lead" });
    const ctxA3 = await loadCtxForUser(s.memberA.id);
    await projectService.updateSettings(ctxA3, s.workspace.id, "ENG", { name: "Renamed by lead" });
    await setProjectMember(ctxA3, s.workspace.id, "ENG", { userId: s.memberB.id, role: "member" });

    const ctxB3 = await loadCtxForUser(s.memberB.id);
    await expect(projectService.getScoped(ctxB3, s.workspace.id, "ENG")).resolves.toMatchObject({ name: "Renamed by lead" });
    expect((await listProjectMembers(ownerCtx, s.workspace.id, "ENG")).map((row) => [row.userId, row.role])).toEqual(
      expect.arrayContaining([
        [s.memberA.id, "lead"],
        [s.memberB.id, "member"],
      ]),
    );
  });

  it("lets a listed lead update and archive through the server actions, but not a member", async () => {
    const s = await setup();
    const ownerCtx = await loadCtxForUser(s.owner.id);
    await setProjectMember(ownerCtx, s.workspace.id, "ENG", { userId: s.memberA.id, role: "lead" });
    await restrict(s.workspace.id, "ENG");
    await setProjectMember(ownerCtx, s.workspace.id, "ENG", { userId: s.memberB.id, role: "member" });
    const target = { workspaceId: s.workspace.id, key: "ENG" };

    actor.ctx = await loadCtxForUser(s.memberB.id);
    expect((await updateProjectSettingsAction({ ...target, name: "Nope" })).ok).toBe(false);
    expect((await archiveProjectAction(target)).ok).toBe(false);

    actor.ctx = await loadCtxForUser(s.memberA.id);
    expect(await updateProjectSettingsAction({ ...target, name: "By lead" })).toMatchObject({ ok: true, data: { name: "By lead" } });
    const archived = await archiveProjectAction(target);
    expect(archived.ok && archived.data.archivedAt).toBeTruthy();

    // Archived projects are hidden from normal reads/writes; a lead can restore.
    const leadCtx = await loadCtxForUser(s.memberA.id);
    expect(can(leadCtx, "project:view", { workspaceId: s.workspace.id, projectId: archived.ok ? archived.data.id : "" })).toBe(false);
    expect(can(leadCtx, "project:restore", { workspaceId: s.workspace.id, projectId: archived.ok ? archived.data.id : "" })).toBe(true);
    await expect(projectForAccessRequest(leadCtx, s.workspace.id, "ENG")).rejects.toThrow("Project not found");
    actor.ctx = leadCtx;
    expect((await updateProjectSettingsAction({ ...target, name: "While archived" })).ok).toBe(false);
    expect(await restoreProjectAction(target)).toMatchObject({ ok: true, data: { archivedAt: null } });
    actor.ctx = await loadCtxForUser(s.memberA.id);
    expect(await updateProjectSettingsAction({ ...target, name: "After restore" })).toMatchObject({ ok: true });
  });

  it("unlisting everyone leaves the project restricted; non-leads cannot manage members", async () => {
    const s = await setup();
    const ownerCtx = await loadCtxForUser(s.owner.id);
    await setProjectMember(ownerCtx, s.workspace.id, "ENG", { userId: s.memberA.id, role: "member" });
    await restrict(s.workspace.id, "ENG");

    const ctxA = await loadCtxForUser(s.memberA.id);
    await expect(setProjectMember(ctxA, s.workspace.id, "ENG", { userId: s.memberB.id, role: "member" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    await setProjectMember(ownerCtx, s.workspace.id, "ENG", { userId: s.memberA.id, role: null });
    const ctxB = await loadCtxForUser(s.memberB.id);
    await expect(projectService.getScoped(ctxB, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
    expect(await listProjectMembers(ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });

  it("keeps restricted-project comments, links, search targets and attachments hidden from unlisted members", async () => {
    const s = await setup();
    const ownerCtx = await loadCtxForUser(s.owner.id);
    const engTicket = await createTicket({ projectId: s.project.id, reporterId: s.owner.id, title: "Open work" });
    const opsProject = await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    const opsTicket = await createTicket({ projectId: opsProject.id, reporterId: s.owner.id, title: "Secret plans" });

    // Restrict OPS to memberA only; ENG stays unrestricted until the comment check below.
    await setProjectMember(ownerCtx, s.workspace.id, "OPS", { userId: s.memberA.id, role: "member" });
    await restrict(s.workspace.id, "OPS");
    await linkTicket(ownerCtx, s.workspace.id, "ENG-1", "OPS-1", "relates to");

    const ctxB = await loadCtxForUser(s.memberB.id);
    const ctxA = await loadCtxForUser(s.memberA.id);

    // Link target search hides the restricted ticket; linking to it is not-found.
    const targets = await searchTickets(ctxB, s.workspace.id, "");
    expect(targets.map((target) => `${target.projectKey}-${target.number}`)).toContain("ENG-1");
    expect(targets.map((target) => `${target.projectKey}-${target.number}`)).not.toContain("OPS-1");
    await expect(linkTicket(ctxB, s.workspace.id, "ENG-1", "OPS-1", "blocks")).rejects.toBeInstanceOf(NotFoundError);

    // The pre-existing link row stays out of an unlisted member's ticket detail.
    const detail = await getByKey(ctxB, s.workspace.id, "ENG-1");
    expect(detail.linked.map((entry) => entry.ticket.key)).not.toContain("OPS-1");
    const ownerDetail = await getByKey(ownerCtx, s.workspace.id, "ENG-1");
    expect(ownerDetail.linked.map((entry) => entry.ticket.key)).toContain("OPS-1");

    // Attachment parent ACL: a ready file on the restricted ticket is invisible to B.
    const [file] = await db
      .insert(attachments)
      .values({
        workspaceId: s.workspace.id,
        uploaderId: s.owner.id,
        ticketId: opsTicket.id,
        filename: "plans.pdf",
        mimeType: "application/pdf",
        sizeBytes: 10,
        storageKey: `${s.workspace.id}/${opsTicket.id}/plans.pdf`,
        status: "ready",
      })
      .returning({ id: attachments.id });
    await expect(listTicketAttachments(ctxB, opsTicket.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(downloadUrl(ctxB, file?.id ?? "")).rejects.toBeInstanceOf(NotFoundError);
    await expect(downloadUrl(ctxA, file?.id ?? "")).resolves.toMatch(/https?:\/\//);
    expect(engTicket.number).toBe(1);

    // Comments: restrict ENG to memberA (viewer) — B gets not-found everywhere.
    await setProjectMember(ownerCtx, s.workspace.id, "ENG", { userId: s.memberA.id, role: "viewer" });
    await restrict(s.workspace.id, "ENG");
    const ctxB2 = await loadCtxForUser(s.memberB.id);
    const ctxA2 = await loadCtxForUser(s.memberA.id);
    await expect(createComment(ctxB2, s.workspace.id, "ENG-1", { body: "peek" })).rejects.toBeInstanceOf(NotFoundError);
    await expect(listComments(ctxB2, s.workspace.id, "ENG-1")).rejects.toBeInstanceOf(NotFoundError);
    await expect(createComment(ctxA2, s.workspace.id, "ENG-1", { body: "viewer cannot write" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listComments(ctxA2, s.workspace.id, "ENG-1")).resolves.toEqual([]);
  });
});
