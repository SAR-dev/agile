import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projectMembers } from "@/db/schema/projects";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { can } from "@/lib/permissions/can";
import { setProjectMember } from "@/lib/projects/members";
import { deriveRolePreset } from "@/lib/projects/role-presets";
import { applyRolePreset, create } from "@/lib/projects/service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const lead = await createUser({ name: "Lead" });
  const member = await createUser({ name: "Member" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: lead.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG", leadId: lead.id });
  const ctxFor = (userId: string, role: "owner" | "member", extra?: Partial<Ctx>): Ctx => ({
    userId: extra?.userId ?? userId,
    memberships: extra?.memberships ?? new Map([[workspace.id, role]]),
    systemRole: extra?.systemRole ?? "user",
    projectRoles: extra?.projectRoles ?? new Map(),
    restrictedProjects: extra?.restrictedProjects ?? new Set(),
    ...(extra?.apiTokenId ? { apiTokenId: extra.apiTokenId } : {}),
    ...(extra?.apiWorkspaceId ? { apiWorkspaceId: extra.apiWorkspaceId } : {}),
    ...(extra?.apiScopes ? { apiScopes: extra.apiScopes } : {}),
  });
  const leadCtx = ctxFor(lead.id, "member", {
    projectRoles: new Map([[project.id, "lead"]]),
    restrictedProjects: new Set([project.id]),
  });
  return { owner, lead, member, workspace, project, ownerCtx: ctxFor(owner.id, "owner"), leadCtx, memberCtx: ctxFor(member.id, "member") };
}

async function rowsFor(projectId: string) {
  return db.select().from(projectMembers).where(eq(projectMembers.projectId, projectId));
}

beforeEach(async () => {
  await resetTestDb();
});

describe("role presets (E4)", () => {
  it("applies core-team then stakeholders then open, deriving each label", async () => {
    const s = await setup();
    const people = [
      { id: s.owner.id, role: "owner" as const },
      { id: s.lead.id, role: "member" as const },
      { id: s.member.id, role: "member" as const },
    ];

    expect((await applyRolePreset(s.ownerCtx, s.workspace.id, "ENG", "core-team")).changedCount).toBeGreaterThan(0);
    let rows = await rowsFor(s.project.id);
    expect(rows.map((row) => [row.userId, row.role])).toEqual([[s.lead.id, "lead"]]);
    expect(deriveRolePreset(true, rows, people, s.lead.id)).toBe("core-team");
    // Unlisted member can no longer view the project (loaded-cache ctx, as getCtx builds).
    const restrictedMemberCtx: Ctx = { ...s.memberCtx, projectRoles: new Map(), restrictedProjects: new Set([s.project.id]) };
    expect(can(restrictedMemberCtx, "project:view", { workspaceId: s.workspace.id, projectId: s.project.id })).toBe(false);

    await applyRolePreset(s.ownerCtx, s.workspace.id, "ENG", "stakeholders");
    rows = await rowsFor(s.project.id);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: s.lead.id, role: "lead" }),
        expect.objectContaining({ userId: s.member.id, role: "viewer" }),
      ]),
    );
    expect(deriveRolePreset(true, rows, people, s.lead.id)).toBe("stakeholders");

    await applyRolePreset(s.ownerCtx, s.workspace.id, "ENG", "open");
    rows = await rowsFor(s.project.id);
    expect(rows).toEqual([]);
    expect(deriveRolePreset(false, rows, people, s.lead.id)).toBe("open");
  });

  it("keeps existing leads when core-team is applied over mixed rows", async () => {
    const s = await setup();
    await setProjectMember(s.ownerCtx, s.workspace.id, "ENG", { userId: s.member.id, role: "member" });
    const applied = await applyRolePreset(s.leadCtx, s.workspace.id, "ENG", "core-team");
    expect(applied.changedCount).toBeGreaterThan(0);
    const rows = await rowsFor(s.project.id);
    expect(rows.map((row) => [row.userId, row.role])).toEqual([[s.lead.id, "lead"]]);
  });

  it("refuses core-team on a lead-less project instead of silently opening it", async () => {
    const s = await setup();
    const bare = await createProject({ workspaceId: s.workspace.id, key: "BARE" });
    void bare;
    await expect(applyRolePreset(s.ownerCtx, s.workspace.id, "BARE", "core-team")).rejects.toBeInstanceOf(ValidationError);
    await expect(applyRolePreset(s.ownerCtx, s.workspace.id, "BARE", "stakeholders")).rejects.toBeInstanceOf(ValidationError);
    // …while open stays a no-op success.
    expect(await applyRolePreset(s.ownerCtx, s.workspace.id, "BARE", "open")).toEqual({ preset: "open", changedCount: 0 });
  });

  it("applies the preset at project creation", async () => {
    const s = await setup();
    const created = await create(s.ownerCtx, s.workspace.id, {
      key: "NEW",
      name: "NewCo",
      leadId: s.lead.id,
      rolePreset: "stakeholders",
    });
    const rows = await rowsFor(created.id);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: s.lead.id, role: "lead" }),
        expect.objectContaining({ userId: s.member.id, role: "viewer" }),
      ]),
    );
    expect(rows.some((row) => row.userId === s.owner.id)).toBe(false);

    const open = await create(s.ownerCtx, s.workspace.id, { key: "OPN", name: "OpenCo", leadId: s.lead.id, rolePreset: "open" });
    // The primary lead holds the lead role; the project stays open.
    expect(open.restricted).toBe(false);
    expect((await rowsFor(open.id)).map((row) => [row.userId, row.role])).toEqual([[s.lead.id, "lead"]]);
  });
});
