import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx, WorkspaceRole } from "@/lib/permissions/can";
import { DEFAULT_REACTION_EMOJIS, normalizeReactionEmojis, REACTION_EMOJI_PALETTE } from "@/lib/projects/reaction-emojis";
import { setProjectReactionEmojis } from "@/lib/projects/reaction-emojis-service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  // createWorkspace already adds the owner membership.
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const ctxFor = (user: { id: string }, role?: WorkspaceRole, systemRole?: "user" | "admin"): Ctx =>
    ({
      userId: user.id,
      memberships: role ? new Map([[workspace.id, role]]) : new Map(),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole,
    }) as Ctx;
  return { owner, member, outsider, workspace, project, ctxFor };
}

async function storedEmojis(projectId: string): Promise<string[]> {
  const [row] = await db.select({ reactionEmojis: projects.reactionEmojis }).from(projects).where(eq(projects.id, projectId));
  return row?.reactionEmojis ?? [];
}

beforeEach(async () => {
  await resetTestDb();
});

describe("setProjectReactionEmojis", () => {
  it("lets a system admin member set and persist the project's emojis", async () => {
    const { member, workspace, project, ctxFor } = await setup();
    const saved = await setProjectReactionEmojis(ctxFor(member, "member", "admin"), workspace.id, "ENG", ["🔥", "👍"]);
    expect(saved).toEqual(["🔥", "👍"]);
    expect(await storedEmojis(project.id)).toEqual(["🔥", "👍"]);
  });

  it("lets a system admin without a membership set it (system plane)", async () => {
    const { outsider, workspace, project, ctxFor } = await setup();
    const saved = await setProjectReactionEmojis(ctxFor(outsider, undefined, "admin"), workspace.id, "ENG", ["🎉"]);
    expect(saved).toEqual(["🎉"]);
    expect(await storedEmojis(project.id)).toEqual(["🎉"]);
  });

  it("forbids workspace owners and members who are not system admins", async () => {
    const { owner, member, workspace, project, ctxFor } = await setup();
    await expect(setProjectReactionEmojis(ctxFor(owner, "owner"), workspace.id, "ENG", ["🔥"])).rejects.toThrow(ForbiddenError);
    await expect(setProjectReactionEmojis(ctxFor(member, "member"), workspace.id, "ENG", ["🔥"])).rejects.toThrow(ForbiddenError);
    expect(await storedEmojis(project.id)).toEqual([...DEFAULT_REACTION_EMOJIS]);
  });

  it("returns not found for non-members and unknown projects", async () => {
    const { outsider, workspace, project, ctxFor } = await setup();
    await expect(setProjectReactionEmojis(ctxFor(outsider), workspace.id, "ENG", ["🔥"])).rejects.toThrow(NotFoundError);
    await expect(setProjectReactionEmojis(ctxFor(outsider, undefined, "admin"), workspace.id, "NOPE", ["🔥"])).rejects.toThrow(
      NotFoundError,
    );
    expect(await storedEmojis(project.id)).toEqual([...DEFAULT_REACTION_EMOJIS]);
  });

  it("rejects empty, oversized and non-palette sets without writing", async () => {
    const { member, workspace, project, ctxFor } = await setup();
    const admin = ctxFor(member, "member", "admin");
    await expect(setProjectReactionEmojis(admin, workspace.id, "ENG", [])).rejects.toThrow(ValidationError);
    await expect(setProjectReactionEmojis(admin, workspace.id, "ENG", [...REACTION_EMOJI_PALETTE].slice(0, 13))).rejects.toThrow(
      ValidationError,
    );
    await expect(setProjectReactionEmojis(admin, workspace.id, "ENG", ["🦄"])).rejects.toThrow(ValidationError);
    expect(await storedEmojis(project.id)).toEqual([...DEFAULT_REACTION_EMOJIS]);
  });
});

describe("normalizeReactionEmojis", () => {
  it("falls back to the defaults for missing or empty values", () => {
    expect(normalizeReactionEmojis(undefined)).toEqual([...DEFAULT_REACTION_EMOJIS]);
    expect(normalizeReactionEmojis([])).toEqual([...DEFAULT_REACTION_EMOJIS]);
    expect(normalizeReactionEmojis("👍")).toEqual([...DEFAULT_REACTION_EMOJIS]);
  });

  it("de-duplicates and drops non-strings, preserving order", () => {
    expect(normalizeReactionEmojis(["🔥", "👍", "🔥", "", 3, null])).toEqual(["🔥", "👍"]);
  });
});
