import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSpaceAction, movePageAction } from "@/app/actions/wiki";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import * as service from "@/lib/wiki/service";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser();
  const member = await createUser();
  const viewer = await createUser();
  const outsider = await createUser();
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  await createMembership({ workspaceId: workspace.id, userId: viewer.id, role: "member" });
  const otherWorkspace = await createWorkspace({ ownerId: outsider.id });
  const ctx = (user: typeof owner, role: "owner" | "member", ws = workspace.id): Ctx => ({
    userId: user.id,
    memberships: new Map([[ws, role]]),
  });
  const space = await service.createSpace(ctx(owner, "owner"), workspace.id, { key: "ENG", name: "Engineering" });
  return {
    owner,
    member,
    viewer,
    outsider,
    workspace,
    otherWorkspace,
    space,
    ctx,
    ownerCtx: ctx(owner, "owner"),
    memberCtx: ctx(member, "member"),
    viewerCtx: ctx(viewer, "member"),
    outsiderCtx: ctx(outsider, "owner", otherWorkspace.id),
  };
}

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("spaces", () => {
  it("creates a space (owner only) and rejects duplicate keys", async () => {
    const { owner, member, workspace, ctx } = await setup();
    const created = await service.createSpace(ctx(owner, "owner"), workspace.id, { key: "PROD", name: "Product", description: null });
    expect(created.key).toBe("PROD");
    await expect(service.createSpace(ctx(owner, "owner"), workspace.id, { key: "PROD", name: "Dup" })).rejects.toThrow(ValidationError);
    await expect(service.createSpace(ctx(member, "member"), workspace.id, { key: "OPS", name: "Ops" })).rejects.toThrow(ForbiddenError);
  });

  it("resolves effective access: owner admin, member row overrides, default otherwise", async () => {
    const { owner, member, viewer, workspace, space, ctx } = await setup();
    await service.setSpaceMember(ctx(owner, "owner"), workspace.id, space.key, member.id, "edit");
    await service.setSpaceMember(ctx(owner, "owner"), workspace.id, space.key, viewer.id, "view");

    const ownerSpace = await service.getSpace(ctx(owner, "owner"), workspace.id, space.key);
    expect(ownerSpace.access).toBe("admin");
    expect(ownerSpace.members).toHaveLength(2);
    expect(ownerSpace.members.map((row) => row.access)).toEqual(["edit", "view"]);

    expect((await service.getSpace(ctx(member, "member"), workspace.id, space.key)).access).toBe("edit");
    expect((await service.getSpace(ctx(viewer, "member"), workspace.id, space.key)).access).toBe("view");
  });

  it("listSpaces hides archived spaces and reports page counts", async () => {
    const { ownerCtx, workspace, space } = await setup();
    await service.createPage(ownerCtx, workspace.id, space.key, { title: "One", parentId: null });
    const listed = await service.listSpaces(ownerCtx, workspace.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.key).toBe(space.key);
    expect(listed[0]?.pageCount).toBe(1);

    await service.archiveSpace(ownerCtx, workspace.id, space.key);
    expect(await service.listSpaces(ownerCtx, workspace.id)).toHaveLength(0);
    await expect(service.listSpaces({ userId: "x", memberships: new Map() }, workspace.id)).rejects.toThrow(NotFoundError);
  });

  it("only space admins can change settings or membership", async () => {
    const { owner, member, viewer, workspace, space, ctx } = await setup();
    const adminCtx = ctx(owner, "owner");
    await service.setSpaceMember(adminCtx, workspace.id, space.key, member.id, "edit");
    const editorCtx = ctx(member, "member");
    const viewerCtx = ctx(viewer, "member");

    await expect(service.updateSpace(editorCtx, workspace.id, space.key, { name: "Renamed" })).rejects.toThrow(ForbiddenError);
    await expect(service.updateSpace(viewerCtx, workspace.id, space.key, { name: "Nope" })).rejects.toThrow(ForbiddenError);
    await expect(service.setSpaceMember(viewerCtx, workspace.id, space.key, viewer.id, "edit")).rejects.toThrow(ForbiddenError);
    await expect(service.setSpaceMember(adminCtx, workspace.id, space.key, "00000000-0000-4000-8000-000000000000", "view")).rejects.toThrow(
      NotFoundError,
    );

    await service.removeSpaceMember(adminCtx, workspace.id, space.key, member.id);
    const detail = await service.getSpace(adminCtx, workspace.id, space.key, "space:access");
    expect(detail.members).toHaveLength(0);
  });

  it("outsiders cannot see the space at all", async () => {
    const { outsiderCtx, workspace, space } = await setup();
    await expect(service.getSpace(outsiderCtx, workspace.id, space.key)).rejects.toThrow(NotFoundError);
  });
});

describe("page tree", () => {
  it("creates, lists and renames pages; view-only cannot create", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const created = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Home", parentId: null });
    const child = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Sub", parentId: created.id });

    const tree = await service.listTree(ownerCtx, workspace.id, space.key);
    expect(tree).toHaveLength(2);
    expect(tree.map((row) => [row.title, row.versionNumber, row.archived])).toEqual([
      ["Home", null, false],
      ["Sub", null, false],
    ]);
    expect(tree[1]?.parentId).toBe(created.id);

    await service.renamePage(ownerCtx, workspace.id, space.key, child.id, "Subpage");
    expect((await service.listTree(ownerCtx, workspace.id, space.key))[1]?.title).toBe("Subpage");

    await service.setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    await expect(service.createPage(ctx(viewer, "member"), workspace.id, space.key, { title: "Nope" })).rejects.toThrow(ForbiddenError);
  });

  it("rejects a parent from another space", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const other = await service.createSpace(ownerCtx, workspace.id, { key: "OPS", name: "Ops" });
    const foreign = await service.createPage(ownerCtx, workspace.id, other.key, { title: "Foreign" });
    await expect(service.createPage(ownerCtx, workspace.id, space.key, { title: "Bad child", parentId: foreign.id })).rejects.toThrow(
      NotFoundError,
    );
  });

  it("moves pages between parents and reorders with a cycle check", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const root = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Root" });
    const a = await service.createPage(ownerCtx, workspace.id, space.key, { title: "A" });
    const b = await service.createPage(ownerCtx, workspace.id, space.key, { title: "B" });

    await service.movePage(ownerCtx, workspace.id, space.key, b.id, { parentId: null, beforeId: a.id });
    let tree = await service.listTree(ownerCtx, workspace.id, space.key);
    expect(tree.map((row) => row.title)).toEqual(["Root", "B", "A"]);

    await service.movePage(ownerCtx, workspace.id, space.key, b.id, { parentId: a.id, beforeId: null });
    tree = await service.listTree(ownerCtx, workspace.id, space.key);
    expect(tree.find((row) => row.id === b.id)?.parentId).toBe(a.id);

    // Nest A under Root so that A (and its child B) are in Root's subtree.
    await service.movePage(ownerCtx, workspace.id, space.key, a.id, { parentId: root.id, beforeId: null });

    await expect(service.movePage(ownerCtx, workspace.id, space.key, root.id, { parentId: root.id, beforeId: null })).rejects.toThrow(
      ValidationError,
    );
    await expect(service.movePage(ownerCtx, workspace.id, space.key, root.id, { parentId: a.id, beforeId: null })).rejects.toThrow(
      ValidationError,
    );
    await expect(service.movePage(ownerCtx, workspace.id, space.key, a.id, { parentId: b.id, beforeId: null })).rejects.toThrow(
      ValidationError,
    );
    await expect(
      service.movePage(ownerCtx, workspace.id, space.key, b.id, { parentId: null, beforeId: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toThrow(ValidationError);
  });

  it("archives and restores pages", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Old" });
    await service.archivePage(ownerCtx, workspace.id, space.key, page.id);
    expect((await service.listTree(ownerCtx, workspace.id, space.key)).find((row) => row.id === page.id)?.archived).toBe(true);
    await service.restorePage(ownerCtx, workspace.id, space.key, page.id);
    expect((await service.listTree(ownerCtx, workspace.id, space.key)).find((row) => row.id === page.id)?.archived).toBe(false);
  });
});

describe("actions", () => {
  it("createSpaceAction and movePageAction run through the session", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    await login(owner);
    const created = await createSpaceAction({ workspaceId: workspace.id, key: "DOC", name: "Docs" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const pageA = await service.createPage(ownerCtx, workspace.id, space.key, { title: "A" });
    const pageB = await service.createPage(ownerCtx, workspace.id, space.key, { title: "B" });
    const moved = await movePageAction({
      workspaceId: workspace.id,
      spaceKey: space.key,
      pageId: pageB.id,
      parentId: null,
      beforeId: pageA.id,
    });
    expect(moved.ok).toBe(true);
    const tree = await service.listTree(ownerCtx, workspace.id, space.key);
    expect(tree.map((row) => row.title)).toEqual(["B", "A"]);
  });
});
