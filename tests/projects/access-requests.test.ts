import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { notifications } from "@/db/schema/notifications";
import { projectMembers } from "@/db/schema/projects";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { decideAccessRequest, listAccessRequests, requestProjectAccess } from "@/lib/projects/access-requests";
import { setProjectMember } from "@/lib/projects/members";
import { applyRolePreset } from "@/lib/projects/service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace, restrictProject } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup(restricted = true) {
  const owner = await createUser({ name: "Owner" });
  const lead = await createUser({ name: "Lead" });
  const requester = await createUser({ name: "Requester" });
  const plain = await createUser({ name: "Plain" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  for (const user of [lead, requester, plain]) {
    await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  }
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
  const ownerCtx = ctxFor(owner.id, "owner");
  if (restricted) {
    await setProjectMember(ownerCtx, workspace.id, "ENG", { userId: lead.id, role: "lead" });
    await setProjectMember(ownerCtx, workspace.id, "ENG", { userId: plain.id, role: "member" });
    await restrictProject(project.id);
  }
  const leadCtx = ctxFor(lead.id, "member", {
    projectRoles: new Map([[project.id, "lead"]]),
    restrictedProjects: new Set([project.id]),
  });
  return {
    owner,
    lead,
    requester,
    plain,
    workspace,
    project,
    ownerCtx,
    leadCtx,
    requesterCtx: ctxFor(requester.id, "member"),
    plainCtx: ctxFor(plain.id, "member", {
      projectRoles: new Map([[project.id, "member"]]),
      restrictedProjects: new Set([project.id]),
    }),
    ctxFor,
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("request-access flow (E10)", () => {
  it("creates one pending request, notifies leads, and is idempotent", async () => {
    const s = await setup();
    const made = await requestProjectAccess(s.requesterCtx, s.workspace.id, "ENG", "I own the billing epic");
    expect(made).toMatchObject({ userId: s.requester.id, status: "pending", message: "I own the billing epic" });

    const again = await requestProjectAccess(s.requesterCtx, s.workspace.id, "ENG", "changed mind");
    expect(again.id).toBe(made.id);

    const leadNotices = await db.select().from(notifications).where(eq(notifications.type, "access_requested"));
    expect(leadNotices.map((row) => row.userId).sort()).toEqual([s.lead.id, s.owner.id].sort());
  });

  it("approving adds the member role and notifies the requester; deciding twice fails", async () => {
    const s = await setup();
    const made = await requestProjectAccess(s.requesterCtx, s.workspace.id, "ENG", null);

    const decided = await decideAccessRequest(s.leadCtx, s.workspace.id, "ENG", made.id, true);
    expect(decided.status).toBe("approved");
    const rows = await db.select().from(projectMembers).where(eq(projectMembers.projectId, s.project.id));
    expect(rows).toEqual(expect.arrayContaining([expect.objectContaining({ userId: s.requester.id, role: "member" })]));

    const notices = await db.select().from(notifications).where(eq(notifications.userId, s.requester.id));
    expect(notices.some((row) => row.type === "role_changed")).toBe(true);
    await expect(decideAccessRequest(s.leadCtx, s.workspace.id, "ENG", made.id, true)).rejects.toBeInstanceOf(ValidationError);
  });

  it("declining notifies the requester and grants nothing", async () => {
    const s = await setup();
    const made = await requestProjectAccess(s.requesterCtx, s.workspace.id, "ENG", null);
    const decided = await decideAccessRequest(s.ownerCtx, s.workspace.id, "ENG", made.id, false);
    expect(decided.status).toBe("declined");
    const rows = await db.select().from(projectMembers).where(eq(projectMembers.projectId, s.project.id));
    expect(rows.some((row) => row.userId === s.requester.id)).toBe(false);
    const notices = await db.select().from(notifications).where(eq(notifications.userId, s.requester.id));
    expect(notices.some((row) => row.type === "access_decided")).toBe(true);
    expect((await listAccessRequests(s.leadCtx, s.workspace.id, "ENG")).map((row) => row.status)).toEqual(["declined"]);
  });

  it("approving after the project opened adds no row, and never demotes a listed lead", async () => {
    const s = await setup();
    const made = await requestProjectAccess(s.requesterCtx, s.workspace.id, "ENG", null);
    await applyRolePreset(s.ownerCtx, s.workspace.id, "ENG", "open");
    const decided = await decideAccessRequest(s.ownerCtx, s.workspace.id, "ENG", made.id, true);
    expect(decided.status).toBe("approved");
    // Still open: approval must not restrict the project by inserting a row.
    expect(await db.select().from(projectMembers).where(eq(projectMembers.projectId, s.project.id))).toEqual([]);

    // Requester listed as lead in the meantime keeps the lead role on approval.
    const s2 = await setup();
    const made2 = await requestProjectAccess(s2.requesterCtx, s2.workspace.id, "ENG", null);
    await setProjectMember(s2.ownerCtx, s2.workspace.id, "ENG", { userId: s2.requester.id, role: "lead" });
    await decideAccessRequest(s2.ownerCtx, s2.workspace.id, "ENG", made2.id, true);
    const rows = await db.select().from(projectMembers).where(eq(projectMembers.projectId, s2.project.id));
    expect(rows.find((row) => row.userId === s2.requester.id)?.role).toBe("lead");
  });

  it("rejects outsiders, listed members, plain members deciding, and open projects", async () => {
    const s = await setup();
    const made = await requestProjectAccess(s.requesterCtx, s.workspace.id, "ENG", null);
    const outsider = await createUser();
    const outsiderCtx: Ctx = {
      userId: outsider.id,
      memberships: new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    await expect(requestProjectAccess(outsiderCtx, s.workspace.id, "ENG", null)).rejects.toBeInstanceOf(NotFoundError);
    // Already listed (plain member row) cannot request.
    await expect(requestProjectAccess(s.plainCtx, s.workspace.id, "ENG", null)).rejects.toBeInstanceOf(ValidationError);
    // Listed plain member cannot decide (needs lead).
    await expect(decideAccessRequest(s.plainCtx, s.workspace.id, "ENG", made.id, true)).rejects.toBeInstanceOf(ForbiddenError);

    const open = await setup(false);
    await expect(requestProjectAccess(open.requesterCtx, open.workspace.id, "ENG", null)).rejects.toBeInstanceOf(ValidationError);
  });
});
