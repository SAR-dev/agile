import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { listProjectMembers, setProjectMember } from "@/lib/projects/members";
import { create, updateSettings } from "@/lib/projects/service";
import { resetTestDb } from "../factories/test-db";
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
  const ownerCtx: Ctx = { userId: owner.id, memberships: new Map([[workspace.id, "owner"]]), systemRole: "user" };
  const memberCtx: Ctx = { userId: member.id, memberships: new Map([[workspace.id, "member"]]), systemRole: "user" };
  return { owner, member, workspace, ownerCtx, memberCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("primary lead invariant (E1)", () => {
  it("creating a project with a lead keeps it open (a member row would restrict it)", async () => {
    const s = await setup();
    const project = await create(s.ownerCtx, s.workspace.id, { key: "ENG", name: "Engine", leadId: s.member.id });
    expect(project.leadId).toBe(s.member.id);
    expect(await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });

  it("setting the lead on an open project does not restrict it", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    await updateSettings(s.ownerCtx, s.workspace.id, "ENG", { leadId: s.member.id });
    expect(await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });

  it("setting the lead on a restricted project grants the lead role", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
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
  it("blocks demoting or removing the final listed lead while other rows remain", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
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

  it("allows removing the only row (project becomes unrestricted again)", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "ENG" });
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "lead" });
    await expect(setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: null })).resolves.toMatchObject({
      role: null,
    });
    expect(await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });
});
