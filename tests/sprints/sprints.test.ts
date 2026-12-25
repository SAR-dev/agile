import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projectMembers, stars } from "@/db/schema/projects";
import { sprints } from "@/db/schema/sprints";
import { memberships } from "@/db/schema/workspaces";
import { NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import { starredProjectIds } from "@/lib/projects/service";
import { getSprintScoped, listActiveForWorkspace, listForProject } from "@/lib/sprints/queries";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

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

type Setup = {
  owner: { id: string };
  workspace: { id: string; slug: string };
  project: { id: string; key: string };
  otherProject: { id: string; key: string };
  ownerCtx: Ctx;
  strangerCtx: Ctx;
};

async function setup(): Promise<Setup> {
  const owner = await createUser({ name: "Ada Owner" });
  const outsider = await createUser({ name: "Ot Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "acme" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id, slug: "other" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherProject = await createProject({ workspaceId: otherWorkspace.id, key: "EXT" });
  return {
    owner,
    workspace,
    project,
    otherProject,
    ownerCtx: {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"] as const]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    },
    strangerCtx: { userId: outsider.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() },
  };
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("listForProject: sprint list", () => {
  it("sums tickets and points per sprint, ignores other projects and the backlog", async () => {
    const { ownerCtx, workspace, project, otherProject } = await setup();
    const [planned, active] = await db
      .insert(sprints)
      .values([
        { projectId: project.id, name: "Planned", state: "planned", startDate: "2026-12-14", endDate: "2026-12-28" },
        { projectId: project.id, name: "Active", state: "active", goal: "Ship it" },
      ])
      .returning();
    await db.insert(sprints).values({ projectId: otherProject.id, name: "Elsewhere", state: "active" });

    await createTicket({ projectId: project.id, sprintId: active?.id ?? null, title: "Shipped", status: "done", estimate: 3 });
    await createTicket({ projectId: project.id, sprintId: active?.id ?? null, title: "Open", estimate: 2 });
    await createTicket({ projectId: project.id, sprintId: planned?.id ?? null, title: "Later", estimate: 5 });
    await createTicket({ projectId: project.id, title: "Backlog only", estimate: 8 });

    const rows = await listForProject(ownerCtx, workspace.id, "ENG");
    expect(rows.map((row) => row.name)).toEqual(["Active", "Planned"]);

    const [activeRow, plannedRow] = rows;
    expect(activeRow).toMatchObject({
      state: "active",
      goal: "Ship it",
      ticketCount: 2,
      openCount: 1,
      pointsCommitted: 5,
      pointsCompleted: 3,
    });
    expect(plannedRow).toMatchObject({ state: "planned", ticketCount: 1, openCount: 1, pointsCommitted: 5, pointsCompleted: 0 });
    expect(plannedRow?.startDate).toBe("2026-12-14");
    expect(plannedRow?.endDate).toBe("2026-12-28");
  });

  it("refuses a caller outside the workspace", async () => {
    const { strangerCtx, workspace } = await setup();
    await expect(listForProject(strangerCtx, workspace.id, "ENG")).rejects.toThrow("Not found");
  });
});

describe("getSprintScoped: sprint report", () => {
  it("resolves a sprint only inside its own project", async () => {
    const { ownerCtx, workspace, project, otherProject } = await setup();
    const [sprint] = await db
      .insert(sprints)
      .values({ projectId: project.id, name: "Sprint 4", state: "completed", startDate: "2026-11-01", endDate: "2026-11-14" })
      .returning();
    const [foreign] = await db.insert(sprints).values({ projectId: otherProject.id, name: "Other", state: "active" }).returning();

    expect((await getSprintScoped(ownerCtx, workspace.id, "ENG", sprint?.id ?? ""))?.name).toBe("Sprint 4");
    expect(await getSprintScoped(ownerCtx, workspace.id, "NOPE", sprint?.id ?? "")).toBeNull();
    expect(await getSprintScoped(ownerCtx, workspace.id, "ENG", "00000000-0000-4000-8000-000000000099")).toBeNull();
    expect(await getSprintScoped(ownerCtx, workspace.id, "ENG", "s12")).toBeNull();
    // A sprint that exists, but in another workspace's project.
    expect(await getSprintScoped(ownerCtx, workspace.id, "ENG", foreign?.id ?? "")).toBeNull();
  });
});

describe("listActiveForWorkspace: home sprint cards", () => {
  it("returns only active sprints of this workspace with points and days left", async () => {
    const { ownerCtx, workspace, project, otherProject } = await setup();
    const [planned, active] = await db
      .insert(sprints)
      .values([
        { projectId: project.id, name: "Planned", state: "planned" },
        { projectId: project.id, name: "Active", state: "active", endDate: "2099-01-01" },
      ])
      .returning();
    await db.insert(sprints).values({ projectId: otherProject.id, name: "Elsewhere", state: "active" });

    await createTicket({ projectId: project.id, sprintId: active?.id ?? null, estimate: 4, status: "done" });
    await createTicket({ projectId: project.id, sprintId: active?.id ?? null, estimate: 6 });
    await createTicket({ projectId: project.id, sprintId: planned?.id ?? null, estimate: 9 });

    const rows = await listActiveForWorkspace(ownerCtx, workspace.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Active",
      projectId: project.id,
      pointsCommitted: 10,
      pointsCompleted: 4,
      endDate: "2099-01-01",
    });
    expect(rows[0]?.daysLeft).toBeGreaterThan(0);
    expect(planned?.id).toBeTruthy();
  });
});

describe("starredProjectIds", () => {
  it("lists only the caller's starred projects in this workspace", async () => {
    const { owner, ownerCtx, workspace, project, otherProject } = await setup();
    const second = await createProject({ workspaceId: workspace.id, key: "OPS" });
    await db.insert(stars).values([
      { userId: owner.id, targetType: "project", targetId: project.id },
      { userId: owner.id, targetType: "project", targetId: otherProject.id },
    ]);

    expect(await starredProjectIds(ownerCtx, workspace.id)).toEqual([project.id]);
    expect(await starredProjectIds(ownerCtx, workspace.id)).not.toContain(second.id);

    // Someone else's star never leaks into this caller's list.
    const otherCtx: Ctx = {
      userId: (await createUser()).id,
      memberships: new Map([[workspace.id, "member"] as const]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    expect(await starredProjectIds(otherCtx, workspace.id)).toEqual([]);
  });

  it("never returns archived projects", async () => {
    const { owner, ownerCtx, workspace, project } = await setup();
    await db.insert(stars).values({ userId: owner.id, targetType: "project", targetId: project.id });
    const { projects } = await import("@/db/schema/projects");
    await db.update(projects).set({ archivedAt: new Date() }).where(eq(projects.id, project.id));
    expect(await starredProjectIds(ownerCtx, workspace.id)).toEqual([]);
  });
});

describe("restricted projects: sprint reads", () => {
  it("hide sprint metadata from unlisted members but not from the owner", async () => {
    const { owner, workspace, project } = await setup();
    const member = await createUser({ name: "Moe Member" });
    await db.insert(memberships).values({ workspaceId: workspace.id, userId: member.id, role: "member" });
    // Restrict the project to the owner.
    await db.insert(projectMembers).values({ projectId: project.id, userId: owner.id, role: "lead" });
    await restrictProject(project.id);
    const [sprint] = await db.insert(sprints).values({ projectId: project.id, name: "Hidden Sprint", state: "active" }).returning();
    if (!sprint) throw new Error("missing sprint");

    const memberCtx = await loadCtxForUser(member.id);
    const ownerCtx = await loadCtxForUser(owner.id);

    await expect(listForProject(memberCtx, workspace.id, project.key)).rejects.toBeInstanceOf(NotFoundError);
    expect(await getSprintScoped(memberCtx, workspace.id, project.key, sprint.id)).toBeNull();
    expect(await listActiveForWorkspace(memberCtx, workspace.id)).toEqual([]);

    expect((await listForProject(ownerCtx, workspace.id, project.key)).map((row) => row.id)).toEqual([sprint.id]);
    expect((await getSprintScoped(ownerCtx, workspace.id, project.key, sprint.id))?.id).toBe(sprint.id);
  });
});
