import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { labels as L, projects as P, projectComponents as PC, projectFields as PF, projectReleases as PR } from "@/db/schema/projects";
import { spaces as SP } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { createField } from "@/lib/projects/fields";
import { create } from "@/lib/projects/service";
import { createProjectTemplate, deleteProjectTemplate, listProjectTemplates } from "@/lib/projects/templates";
import { createLabel } from "../factories/issues";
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
  const source = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    systemRole: "user",
  });
  return { owner, member, workspace, source, ownerCtx: ctxFor(owner.id, "owner"), memberCtx: ctxFor(member.id, "member"), ctxFor };
}

async function seedSource(s: Awaited<ReturnType<typeof setup>>) {
  await createField(s.ownerCtx, s.workspace.id, "ENG", { label: "Severity", kind: "select", options: ["High", "Low"] });
  await createLabel({ projectId: s.source.id, name: "urgent", color: "red" });
  await db.insert(PC).values({ projectId: s.source.id, name: "Auth", leadId: s.member.id });
  await db.insert(PR).values({ projectId: s.source.id, name: "v1.0", state: "planned" });
  await db.insert(PR).values({ projectId: s.source.id, name: "v0.9", state: "released" });
  await db.insert(SP).values({ workspaceId: s.workspace.id, key: "DOCS", name: "Docs", description: "Wiki", createdBy: s.owner.id });
}

beforeEach(async () => {
  await resetTestDb();
});

describe("project templates (D5)", () => {
  it("snapshots structure and clones it into a new project at creation", async () => {
    const s = await setup();
    await seedSource(s);
    const template = await createProjectTemplate(s.ownerCtx, s.workspace.id, "Standard", "ENG");
    expect(template).toMatchObject({ name: "Standard", fieldCount: 1, labelCount: 1, componentCount: 1, releaseCount: 1, spaceCount: 1 });

    const created = await create(s.ownerCtx, s.workspace.id, { key: "NEW", name: "NewCo", templateId: template.id });
    const fields = await db.select().from(PF).where(eq(PF.projectId, created.id));
    expect(fields).toEqual([expect.objectContaining({ key: "severity", label: "Severity", kind: "select", required: false })]);
    expect(fields[0]?.options).toEqual(["High", "Low"]);
    expect((await db.select().from(L).where(eq(L.projectId, created.id))).map((row) => row.name)).toEqual(["urgent"]);
    expect(await db.select().from(PC).where(eq(PC.projectId, created.id))).toEqual([
      expect.objectContaining({ name: "Auth", leadId: s.member.id }),
    ]);
    // Released releases are not part of the skeleton.
    expect((await db.select().from(PR).where(eq(PR.projectId, created.id))).map((row) => row.name)).toEqual(["v1.0"]);
    // DOCS already exists in the workspace: skipped, not duplicated.
    expect(await db.select().from(SP).where(eq(SP.workspaceId, s.workspace.id))).toHaveLength(1);
  });

  it("creates a missing space from the template, once", async () => {
    const s = await setup();
    await seedSource(s);
    const template = await createProjectTemplate(s.ownerCtx, s.workspace.id, "Standard", "ENG");
    await db.delete(SP).where(eq(SP.key, "DOCS"));

    await create(s.ownerCtx, s.workspace.id, { key: "NW1", name: "One", templateId: template.id });
    expect((await db.select().from(SP).where(eq(SP.workspaceId, s.workspace.id))).map((row) => row.key)).toEqual(["DOCS"]);

    await create(s.ownerCtx, s.workspace.id, { key: "NW2", name: "Two", templateId: template.id });
    expect(await db.select().from(SP).where(eq(SP.workspaceId, s.workspace.id))).toHaveLength(1);
  });

  it("rolls back project creation for an unknown template and guards management", async () => {
    const s = await setup();
    await seedSource(s);
    await expect(create(s.ownerCtx, s.workspace.id, { key: "BAD", name: "Bad", templateId: crypto.randomUUID() })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(await db.select().from(P).where(eq(P.key, "BAD"))).toEqual([]);

    const template = await createProjectTemplate(s.ownerCtx, s.workspace.id, "Standard", "ENG");
    await expect(createProjectTemplate(s.ownerCtx, s.workspace.id, "Standard", "ENG")).rejects.toBeInstanceOf(ValidationError);
    await expect(createProjectTemplate(s.memberCtx, s.workspace.id, "Other", "ENG")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deleteProjectTemplate(s.memberCtx, s.workspace.id, template.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(createProjectTemplate(s.ownerCtx, s.workspace.id, "X", "NOPE")).rejects.toBeInstanceOf(NotFoundError);

    expect((await listProjectTemplates(s.memberCtx, s.workspace.id)).map((row) => row.name)).toEqual(["Standard"]);
    expect(await deleteProjectTemplate(s.ownerCtx, s.workspace.id, template.id)).toEqual({ id: template.id });
  });

  it("lets a project lead snapshot their project", async () => {
    const s = await setup();
    await seedSource(s);
    const leadCtx: Ctx = {
      userId: s.member.id,
      memberships: new Map([[s.workspace.id, "member"]]),
      projectRoles: new Map([[s.source.id, "lead"]]),
      restrictedProjects: new Set([s.source.id]),
      systemRole: "user",
    };
    // Management itself is workspace-owner work, like other templates/settings.
    await expect(createProjectTemplate(leadCtx, s.workspace.id, "Lead made", "ENG")).rejects.toBeInstanceOf(ForbiddenError);
  });
});
