import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { notificationPrefs } from "@/db/schema/identity";
import { notifications } from "@/db/schema/notifications";
import { projects } from "@/db/schema/projects";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { listMemberChanges, listProjectMembers, setProjectMember } from "@/lib/projects/members";
import { create, updateSettings } from "@/lib/projects/service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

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
  return { owner, member, workspace, ownerCtx, memberCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("primary lead invariant (E1)", () => {
  it("creating a project with a lead grants the role and keeps the project open", async () => {
    const s = await setup();
    const project = await create(s.ownerCtx, s.workspace.id, { key: "ENG", name: "Engine", leadId: s.member.id });
    expect(project.leadId).toBe(s.member.id);
    expect(project.restricted).toBe(false);
    const members = await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG");
    expect(members).toEqual([expect.objectContaining({ userId: s.member.id, role: "lead" })]);
  });

  it("setting the lead on an open project does not restrict it", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    const updated = await updateSettings(s.ownerCtx, s.workspace.id, "ENG", { leadId: s.member.id });
    expect(updated.restricted).toBe(false);
  });

  it("setting the lead on a restricted project grants the lead role", async () => {
    const s = await setup();
    await restrictProject((await createProject({ workspaceId: s.workspace.id, key: "ENG" })).id);
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.owner.id, role: "lead" });
    await updateSettings(s.ownerCtx, s.workspace.id, "ENG", { leadId: s.member.id });
    const members = await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG");
    expect(members).toEqual(expect.arrayContaining([expect.objectContaining({ userId: s.member.id, role: "lead" })]));
  });

  it("setting the lead upgrades an existing member row to lead", async () => {
    const s = await setup();
    const project = await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "viewer" });
    await updateSettings(s.ownerCtx, s.workspace.id, "ENG", { leadId: s.member.id });
    void project;
    const members = await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG");
    expect(members).toEqual([expect.objectContaining({ userId: s.member.id, role: "lead" })]);
  });

  it("demoting or removing the primary lead clears projects.lead_id", async () => {
    const s = await setup();
    await create(s.ownerCtx, s.workspace.id, { key: "ENG", name: "Engine", leadId: s.member.id });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.owner.id, role: "lead" });

    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "member" });
    const [row] = await db.select().from(projects).where(eq(projects.key, "ENG"));
    expect(row?.leadId).toBeNull();
  });
});

describe("last-lead protection (E2)", () => {
  it("blocks demoting or removing the final listed lead on a restricted project", async () => {
    const s = await setup();
    const project = await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    await restrictProject(project.id);
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.owner.id, role: "lead" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "member" });

    const demote = setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.owner.id, role: "member" });
    await expect(demote).rejects.toBeInstanceOf(ValidationError);
    await expect(demote.catch((error: unknown) => error)).resolves.toMatchObject({ fields: { role: "last_lead" } });
    await expect(setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.owner.id, role: null })).rejects.toBeInstanceOf(
      ValidationError,
    );

    // Promoting a second lead unblocks the demotion.
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "lead" });
    await expect(setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.owner.id, role: "member" })).resolves.toMatchObject({
      role: "member",
    });
  });

  it("allows removing the only lead of an open project", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "lead" });
    await expect(setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: null })).resolves.toMatchObject({
      role: null,
    });
    expect(await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });
});

describe("role-change audit and notification (E3)", () => {
  async function quietPrefs(userId: string) {
    await db.insert(notificationPrefs).values({ userId, type: "role_changed", inApp: true, email: false });
  }

  it("audits add/change/remove in one transaction and notifies the affected user", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    await quietPrefs(s.member.id);

    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "viewer" });
    // Re-setting the same role is not a change: no second audit row or notification.
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "viewer" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "lead" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: null });

    const changes = await listMemberChanges(s.ownerCtx, s.workspace.id, "ENG");
    expect(changes.map((change) => [change.fromRole, change.toRole])).toEqual([
      ["lead", null],
      ["viewer", "lead"],
      [null, "viewer"],
    ]);
    expect(changes[0]).toMatchObject({ targetName: "Member", actorName: "Owner" });

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, s.member.id))
      .orderBy(notifications.createdAt, notifications.id);
    expect(rows.map((row) => row.type)).toEqual(["role_changed", "role_changed", "role_changed"]);
    expect(rows[0]?.payload).toMatchObject({ projectKey: "ENG", fromRole: null, toRole: "viewer" });

    // The audit surface is leads/owners only.
    await expect(listMemberChanges(s.memberCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(ForbiddenError);
    const outsider = await createUser({ name: "Outsider" });
    const outsiderCtx: Ctx = { userId: outsider.id, memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() };
    await expect(listMemberChanges(outsiderCtx, s.workspace.id, "ENG")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("audits and notifies the lead-role upgrade from setting the primary lead", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    await quietPrefs(s.member.id);
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.owner.id, role: "lead" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "viewer" });

    await updateSettings(s.ownerCtx, s.workspace.id, "ENG", { leadId: s.member.id });

    const changes = await listMemberChanges(s.ownerCtx, s.workspace.id, "ENG");
    expect(changes[0]).toMatchObject({ targetName: "Member", fromRole: "viewer", toRole: "lead" });
    const rows = await db.select().from(notifications).where(eq(notifications.userId, s.member.id));
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.payload)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fromRole: null, toRole: "viewer" }),
        expect.objectContaining({ fromRole: "viewer", toRole: "lead" }),
      ]),
    );
  });
});
