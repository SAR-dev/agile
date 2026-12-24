import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createComponent, deleteComponent, listComponents, updateComponent } from "@/lib/projects/components";
import { createRelease, listReleases, releaseTicketCounts, updateRelease } from "@/lib/projects/releases";
import { create } from "@/lib/tickets/create";
import { getByKey, listTickets } from "@/lib/tickets/read-model";
import { update } from "@/lib/tickets/update";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    project,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("project releases", () => {
  it("creates and lists releases earliest-start first", async () => {
    const s = await setup();
    await createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v1.1", startDate: "2027-02-01", releaseDate: "2027-03-01" });
    const first = await createRelease(s.ownerCtx, s.workspace.id, "ENG", {
      name: "v1.0",
      startDate: "2026-12-01",
      releaseDate: "2027-01-15",
    });
    expect(first).toMatchObject({ name: "v1.0", state: "planned", startDate: "2026-12-01", releaseDate: "2027-01-15" });
    expect((await listReleases(s.memberCtx, s.workspace.id, "ENG")).map((r) => r.name)).toEqual(["v1.0", "v1.1"]);
  });

  it("enforces forward-only state transitions with archive/restore", async () => {
    const s = await setup();
    const release = await createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v2.0" });
    await expect(updateRelease(s.ownerCtx, s.workspace.id, "ENG", release.id, { state: "released" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const active = await updateRelease(s.ownerCtx, s.workspace.id, "ENG", release.id, { state: "active" });
    expect(active.state).toBe("active");
    const released = await updateRelease(s.ownerCtx, s.workspace.id, "ENG", release.id, { state: "released" });
    expect(released.state).toBe("released");
    await expect(updateRelease(s.ownerCtx, s.workspace.id, "ENG", release.id, { state: "planned" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    const archived = await updateRelease(s.ownerCtx, s.workspace.id, "ENG", release.id, { state: "archived" });
    expect(archived.state).toBe("archived");
    await expect(updateRelease(s.ownerCtx, s.workspace.id, "ENG", release.id, { state: "active" })).rejects.toBeInstanceOf(ValidationError);
    const restored = await updateRelease(s.ownerCtx, s.workspace.id, "ENG", release.id, { state: "planned" });
    expect(restored.state).toBe("planned");
  });

  it("rejects duplicate names and start dates after release dates", async () => {
    const s = await setup();
    await createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v1.0" });
    await expect(createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v1.0" })).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v3.0", startDate: "2027-05-01", releaseDate: "2027-04-01" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("restricts management to owners and hides other workspaces' projects", async () => {
    const s = await setup();
    await expect(createRelease(s.memberCtx, s.workspace.id, "ENG", { name: "Nope" })).rejects.toBeInstanceOf(ForbiddenError);
    const release = await createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v1.0" });
    await expect(updateRelease(s.memberCtx, s.workspace.id, "ENG", release.id, { name: "X" })).rejects.toBeInstanceOf(ForbiddenError);
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(listReleases(outsiderCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("project components", () => {
  it("creates components with a member lead and lists them with lead names", async () => {
    const s = await setup();
    const created = await createComponent(s.ownerCtx, s.workspace.id, "ENG", { name: "Billing", leadId: s.member.id });
    expect(created).toMatchObject({ name: "Billing", leadId: s.member.id, leadName: expect.any(String) });
    expect((await listComponents(s.memberCtx, s.workspace.id, "ENG")).map((r) => r.name)).toEqual(["Billing"]);
  });

  it("rejects duplicate names and non-member leads", async () => {
    const s = await setup();
    await createComponent(s.ownerCtx, s.workspace.id, "ENG", { name: "Billing" });
    await expect(createComponent(s.ownerCtx, s.workspace.id, "ENG", { name: "Billing" })).rejects.toBeInstanceOf(ValidationError);
    const outsider = await createUser();
    await expect(createComponent(s.ownerCtx, s.workspace.id, "ENG", { name: "Core", leadId: outsider.id })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("updates the lead and deleting a component unassigns its tickets", async () => {
    const s = await setup();
    const component = await createComponent(s.ownerCtx, s.workspace.id, "ENG", { name: "Onboarding" });
    const updated = await updateComponent(s.ownerCtx, s.workspace.id, "ENG", component.id, { leadId: s.owner.id });
    expect(updated.leadId).toBe(s.owner.id);

    const created = await create(s.ownerCtx, s.workspace.id, {
      title: "Tracked",
      projectKey: "ENG",
      type: "task",
      componentId: component.id,
    });
    expect((await getByKey(s.ownerCtx, s.workspace.id, created.key)).componentName).toBe("Onboarding");

    await deleteComponent(s.ownerCtx, s.workspace.id, "ENG", component.id);
    expect(await listComponents(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
    expect((await getByKey(s.ownerCtx, s.workspace.id, created.key)).componentId).toBeNull();
  });

  it("restricts management to owners", async () => {
    const s = await setup();
    await expect(createComponent(s.memberCtx, s.workspace.id, "ENG", { name: "Nope" })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("counts done and total tickets per release in one grouped query", async () => {
    const s = await setup();
    const release = await createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v1.0" });
    const empty = await createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v2.0" });
    await create(s.ownerCtx, s.workspace.id, { title: "Done one", projectKey: "ENG", type: "task", releaseId: release.id, status: "done" });
    await create(s.ownerCtx, s.workspace.id, { title: "Open one", projectKey: "ENG", type: "task", releaseId: release.id });
    await create(s.ownerCtx, s.workspace.id, { title: "Untracked", projectKey: "ENG", type: "task" });

    const counts = await releaseTicketCounts(s.memberCtx, s.workspace.id, "ENG");
    expect(counts.get(release.id)).toEqual({ total: 2, done: 1 });
    // Releases with no tickets are absent; the page defaults them to zero.
    expect(counts.has(empty.id)).toBe(false);
  });
});

describe("tickets carry releases and components", () => {
  it("assigns on create/update, rejects cross-project refs, and filters lists", async () => {
    const s = await setup();
    const release = await createRelease(s.ownerCtx, s.workspace.id, "ENG", { name: "v1.0" });
    const component = await createComponent(s.ownerCtx, s.workspace.id, "ENG", { name: "Billing" });
    const otherProject = await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    const foreignRelease = await createRelease(s.ownerCtx, s.workspace.id, "OPS", { name: "v9" });
    void otherProject;

    await expect(
      create(s.ownerCtx, s.workspace.id, { title: "Bad ref", projectKey: "ENG", type: "task", releaseId: foreignRelease.id }),
    ).rejects.toBeInstanceOf(ValidationError);

    const created = await create(s.ownerCtx, s.workspace.id, {
      title: "Tracked",
      projectKey: "ENG",
      type: "task",
      releaseId: release.id,
      componentId: component.id,
    });
    expect(created).toMatchObject({ releaseId: release.id, releaseName: "v1.0", componentId: component.id, componentName: "Billing" });

    await create(s.ownerCtx, s.workspace.id, { title: "Untracked", projectKey: "ENG", type: "task" });
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG", { releaseId: release.id })).map((i) => i.title)).toEqual(["Tracked"]);
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG", { componentId: component.id })).map((i) => i.title)).toEqual(["Tracked"]);
    expect((await listTickets(s.ownerCtx, s.workspace.id, "ENG", { releaseId: null })).map((i) => i.title)).toEqual(["Untracked"]);

    const updated = await update(s.ownerCtx, s.workspace.id, created.key, { releaseId: null });
    expect(updated.releaseId).toBeNull();
    await expect(update(s.ownerCtx, s.workspace.id, created.key, { componentId: foreignRelease.id })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
