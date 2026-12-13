import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { labels } from "@/db/schema/projects";
import type { Ctx } from "@/lib/permissions/can";
import { resolveLabelColor } from "@/lib/projects/constants";
import { createLabel, renameLabel } from "@/lib/projects/service";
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
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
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
  return { owner, member, workspace, project, ownerCtx, memberCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("resolveLabelColor", () => {
  it("passes tokens through and maps legacy hex values", () => {
    expect(resolveLabelColor("red")).toBe("red");
    expect(resolveLabelColor("#6B6157")).toBe("neutral");
    expect(resolveLabelColor("#0F766E")).toBe("teal");
    expect(resolveLabelColor("#C9372C")).toBe("red");
    expect(resolveLabelColor("#123456")).toBe("neutral");
    expect(resolveLabelColor(undefined)).toBe("neutral");
    expect(resolveLabelColor(null)).toBe("neutral");
  });
});

describe("label colours (A13)", () => {
  it("stores the chosen token and recolours on rename", async () => {
    const s = await setup();
    const created = await createLabel(s.ownerCtx, s.workspace.id, "ENG", { name: "urgent", color: "red" });
    expect(created.color).toBe("red");

    const renamed = await renameLabel(s.ownerCtx, s.workspace.id, "ENG", created.id, "urgent", "blue");
    expect(renamed.color).toBe("blue");

    const [row] = await db.select().from(labels).where(eq(labels.id, created.id));
    expect(row?.color).toBe("blue");
  });

  it("keeps the stored colour when renaming without a colour", async () => {
    const s = await setup();
    const created = await createLabel(s.ownerCtx, s.workspace.id, "ENG", { name: "later", color: "green" });
    const renamed = await renameLabel(s.ownerCtx, s.workspace.id, "ENG", created.id, "later renamed");
    expect(renamed.color).toBe("green");
  });
});
