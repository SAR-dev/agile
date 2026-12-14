import { count } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { invites } from "@/db/schema/workspaces";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { bulkSetProjectMembers, copyProjectTeam, listMemberChanges, listProjectMembers } from "@/lib/projects/members";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner", email: "owner@example.test" });
  const member = await createUser({ name: "Member", email: "member@example.test" });
  const third = await createUser({ name: "Third", email: "third@example.test" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: third.id, role: "member" });
  await createProject({ workspaceId: workspace.id, key: "ENG" });
  await createProject({ workspaceId: workspace.id, key: "OPS" });
  const ctx = (user: typeof owner, role: "owner" | "member"): Ctx => ({
    userId: user.id,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    third,
    workspace,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("bulk member add (E9)", () => {
  it("applies known members and reports unknown/invalid/duplicate rows without inviting", async () => {
    const s = await setup();
    const results = await bulkSetProjectMembers(s.ownerCtx, s.workspace.id, "ENG", [
      { email: "Member@Example.Test", role: "viewer" },
      { email: "third@example.test", role: "lead" },
      { email: "ghost@example.test", role: "member" },
      { email: "not-an-email", role: "member" },
      { email: "member@example.test", role: "member" },
    ]);

    expect(results.map((row) => [row.email, row.status, row.message])).toEqual([
      ["member@example.test", "success", "applied"],
      ["third@example.test", "success", "applied"],
      ["ghost@example.test", "failed", "unknown_email"],
      ["not-an-email", "failed", "invalid_email"],
      ["member@example.test", "skipped", "duplicate"],
    ]);

    const members = await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG");
    expect(members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: s.member.id, role: "viewer" }),
        expect.objectContaining({ userId: s.third.id, role: "lead" }),
      ]),
    );

    // Nobody was invited implicitly, and the audit trail saw the two real changes.
    const [{ value: inviteCount }] = await db.select({ value: count() }).from(invites);
    expect(inviteCount).toBe(0);
    expect(await listMemberChanges(s.ownerCtx, s.workspace.id, "ENG")).toHaveLength(2);

    // Re-applying the same role is a skipped row, not another change.
    const again = await bulkSetProjectMembers(s.ownerCtx, s.workspace.id, "ENG", [{ email: "member@example.test", role: "viewer" }]);
    expect(again).toEqual([expect.objectContaining({ status: "skipped", message: "already" })]);
  });

  it("rejects bulk adds from non-leads and outsiders", async () => {
    const s = await setup();
    await expect(
      bulkSetProjectMembers(s.memberCtx, s.workspace.id, "ENG", [{ email: "third@example.test", role: "member" }]),
    ).rejects.toBeInstanceOf(ForbiddenError);
    const outsider = await createUser({ name: "Outsider" });
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(
      bulkSetProjectMembers(outsiderCtx, s.workspace.id, "ENG", [{ email: "third@example.test", role: "member" }]),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG")).toEqual([]);
  });
});

describe("copy project team (E9)", () => {
  it("unions the source team into the target with per-row results", async () => {
    const s = await setup();
    await bulkSetProjectMembers(s.ownerCtx, s.workspace.id, "OPS", [
      { email: "member@example.test", role: "lead" },
      { email: "third@example.test", role: "viewer" },
    ]);
    await bulkSetProjectMembers(s.ownerCtx, s.workspace.id, "ENG", [{ email: "owner@example.test", role: "member" }]);

    const results = await copyProjectTeam(s.ownerCtx, s.workspace.id, "ENG", "OPS");
    expect(results.map((row) => [row.status, row.message])).toEqual([
      ["success", "applied"],
      ["success", "applied"],
    ]);

    // Target-only members are kept (union, not replace).
    const members = await listProjectMembers(s.ownerCtx, s.workspace.id, "ENG");
    expect(members).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: s.owner.id, role: "member" }),
        expect.objectContaining({ userId: s.member.id, role: "lead" }),
        expect.objectContaining({ userId: s.third.id, role: "viewer" }),
      ]),
    );

    // Copying again is all skips; copying a project onto itself is rejected.
    const again = await copyProjectTeam(s.ownerCtx, s.workspace.id, "ENG", "OPS");
    expect(again.every((row) => row.status === "skipped" && row.message === "already")).toBe(true);
    await expect(copyProjectTeam(s.ownerCtx, s.workspace.id, "ENG", "ENG")).rejects.toBeInstanceOf(ValidationError);
  });
});
