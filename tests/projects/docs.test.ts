import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { projects } from "@/db/schema/projects";
import { pagePermissions } from "@/db/schema/wiki";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { loadCtxForUser } from "@/lib/permissions/ctx";
import {
  listLinkableSpaces,
  listProjectSpaceDetails,
  listProjectSpaces,
  listSpaceProjects,
  recentProjectDocs,
  setSpaceProject,
} from "@/lib/projects/docs";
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

describe("linking a space that another project holds", () => {
  it("is refused until that project unlinks it, and another project cannot unlink it", async () => {
    const s = await setup();
    await createProject({ workspaceId: s.workspace.id, key: "OPS" });
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, true);

    await expect(setSpaceProject(s.ownerCtx, s.workspace.id, "OPS", space.id, true)).rejects.toBeInstanceOf(ConflictError);
    await expect(setSpaceProject(s.ownerCtx, s.workspace.id, "OPS", space.id, false)).rejects.toBeInstanceOf(ConflictError);
    expect(await listProjectSpaces(s.ownerCtx, s.workspace.id, s.project.id)).toHaveLength(1);

    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, false);
    await expect(setSpaceProject(s.ownerCtx, s.workspace.id, "OPS", space.id, true)).resolves.toMatchObject({ key: "DOCS" });
  });

  it("is not offered in project settings", async () => {
    const s = await setup();
    const linked = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await createSpace(s.ownerCtx, s.workspace.id, { key: "FREE", name: "Free" });
    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", linked.id, true);
    expect((await listLinkableSpaces(s.ownerCtx, s.workspace.id)).map((space) => space.key)).toEqual(["FREE"]);
  });
});

describe("space → project map for the shell", () => {
  it("lists linked spaces only, and drops archived ones", async () => {
    const s = await setup();
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await createSpace(s.ownerCtx, s.workspace.id, { key: "FREE", name: "Free" });
    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, true);
    expect(await listSpaceProjects(s.memberCtx, s.workspace.id)).toEqual({ DOCS: "ENG" });

    await archiveSpace(s.ownerCtx, s.workspace.id, "DOCS");
    expect(await listSpaceProjects(s.ownerCtx, s.workspace.id)).toEqual({});
  });

  it("leaves out projects the viewer cannot view", async () => {
    const s = await setup();
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "DOCS", name: "Docs" });
    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, true);
    await db.update(projects).set({ restricted: true }).where(eq(projects.id, s.project.id));

    expect(await listSpaceProjects(await loadCtxForUser(s.memberCtx.userId), s.workspace.id)).toEqual({});
    expect(await listSpaceProjects(await loadCtxForUser(s.ownerCtx.userId), s.workspace.id)).toEqual({ DOCS: "ENG" });
  });

  it("names a closed space only to someone granted one of its pages", async () => {
    const s = await setup();
    const space = await createSpace(s.ownerCtx, s.workspace.id, { key: "PRIVATE", name: "Private" });
    const page = await createPage(s.ownerCtx, s.workspace.id, "PRIVATE", { title: "Shared", parentId: null });
    await updateSpace(s.ownerCtx, s.workspace.id, "PRIVATE", { defaultAccess: "none" });
    await setSpaceProject(s.ownerCtx, s.workspace.id, "ENG", space.id, true);
    expect(await listSpaceProjects(s.memberCtx, s.workspace.id)).toEqual({});

    await db.insert(pagePermissions).values({ pageId: page.id, userId: s.memberCtx.userId, access: "view" });
    expect(await listSpaceProjects(s.memberCtx, s.workspace.id)).toEqual({ PRIVATE: "ENG" });
  });
});
