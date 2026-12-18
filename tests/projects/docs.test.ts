import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { listProjectSpaceDetails, listProjectSpaces, recentProjectDocs, setSpaceProject } from "@/lib/projects/docs";
import { createPage } from "@/lib/wiki/pages";
import { archiveSpace, createSpace, updateSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const outsider = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const project = await createProject({ workspaceId: workspace.id, key: "ENG" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const ctxFor = (userId: string, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId,
    memberships: new Map([[ws, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  return {
    owner,
    member,
    workspace,
    project,
    otherWorkspace,
    ownerCtx: ctxFor(owner.id, "owner"),
    memberCtx: ctxFor(member.id, "member"),
    outsiderCtx: ctxFor(outsider.id, "owner", otherWorkspace.id),
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("project docs", () => {
  it("links a space, lists it for project members and unlinks it", async () => {
    const s = await setup();
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await createPage(s.ownerCtx, s.workspace.id, "DOCS", { title: "Getting started", parentId: null });

    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, true);
    expect(await listProjectSpaces(s.memberCtx, s.workspace.id, s.project.id)).toEqual([{ id: space.id, key: "DOCS", name: "Docs" }]);
    const docs = await recentProjectDocs(s.memberCtx, s.workspace.id, s.project.id);
    expect(docs.map((row) => row.title)).toContain("Getting started");
    expect(docs[0]).toMatchObject({ spaceKey: "DOCS", spaceName: "Docs" });

    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, false);
    expect(await listProjectSpaces(s.ownerCtx, s.workspace.id, s.project.id)).toEqual([]);
  });

  it("only lets project managers link, and only spaces of this workspace", async () => {
    const s = await setup();
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await expect(setSpaceProject(s.memberCtx, s.workspace.id, "ENG", space.id, true)).rejects.toBeInstanceOf(ForbiddenError);

    const foreign = await createSpace(s.outsiderCtx, s.otherWorkspace.id, { key: "OPS", name: "Ops" });
    await expect(setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", foreign.id, true)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("respects space access and hides archived spaces", async () => {
    const s = await setup();
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "PRIVATE", name: "Private" });
    await updateSpace(s.ownerCtx, s.workspace.id, "PRIVATE", { defaultAccess: "none" });
    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, true);

    // The workspace owner is always a space admin; a plain member has no access to a default-none space.
    expect(await listProjectSpaces(s.ownerCtx, s.workspace.id, s.project.id)).toHaveLength(1);
    expect(await listProjectSpaces(s.memberCtx, s.workspace.id, s.project.id)).toEqual([]);

    await archiveSpace(s.ownerCtx, s.workspace.id, "PRIVATE");
    expect(await listProjectSpaces(s.ownerCtx, s.workspace.id, s.project.id)).toEqual([]);
  });

  it("lists linked spaces with page counts for the Docs page, and nothing else", async () => {
    const s = await setup();
    const linked = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await createSpace(s.ownerCtx, s.workspace.id, { key: "OTHER", name: "Not linked" });
    await createPage(s.ownerCtx, s.workspace.id, "DOCS", { title: "Getting started", parentId: null });
    await createPage(s.ownerCtx, s.workspace.id, "DOCS", { title: "Deploying", parentId: null });
    expect(await listProjectSpaceDetails(s.memberCtx, s.workspace.id, s.project.id)).toEqual([]);

    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", linked.id, true);
    const details = await listProjectSpaceDetails(s.memberCtx, s.workspace.id, s.project.id);
    expect(details).toHaveLength(1);
    expect(details[0]).toMatchObject({ key: "DOCS", name: "Docs", pageCount: 2 });
  });

  it("keeps a private linked space out of the Docs page for members without access", async () => {
    const s = await setup();
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "PRIVATE", name: "Private" });
    await updateSpace(s.ownerCtx, s.workspace.id, "PRIVATE", { defaultAccess: "none" });
    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, true);
    expect(await listProjectSpaceDetails(s.ownerCtx, s.workspace.id, s.project.id)).toHaveLength(1);
    expect(await listProjectSpaceDetails(s.memberCtx, s.workspace.id, s.project.id)).toEqual([]);
  });
});
