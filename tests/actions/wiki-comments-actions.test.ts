import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addPageCommentAction,
  deletePageCommentAction,
  listClosedPageCommentsAction,
  listPageCommentsAction,
  pinPageCommentAction,
  resolvePageCommentAction,
  togglePageCommentReactionAction,
  updatePageCommentAction,
} from "@/app/actions/wiki-comments";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { publish } from "@/lib/wiki/drafts";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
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
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.set(SESSION_COOKIE, token);
}

describe("wiki page comment actions", () => {
  it("requires a signed-in member and validates input", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const space = await createSpace(ctx, workspace.id, { key: "DOCS", name: "Docs" });
    const page = await createPage(ctx, workspace.id, space.key, { title: "Guide", parentId: null });
    const scope = { workspaceId: workspace.id, spaceKey: space.key, pageId: page.id };

    expect((await addPageCommentAction({ ...scope, bodyText: "Hi" })).ok).toBe(false);
    await signInAs(stranger.id);
    expect((await addPageCommentAction({ ...scope, bodyText: "Hi" })).ok).toBe(false);
    expect((await listPageCommentsAction(scope)).ok).toBe(false);
  });

  it("adds, updates, reacts, resolves, pins, lists and deletes a page comment", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const ctx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
    };
    const space = await createSpace(ctx, workspace.id, { key: "DOCS", name: "Docs" });
    const page = await createPage(ctx, workspace.id, space.key, { title: "Guide", parentId: null });
    await publish(ctx, workspace.id, space.key, page.id, {
      title: "Guide",
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ text: "Body", type: "text" }] }] },
    });
    const scope = { workspaceId: workspace.id, spaceKey: space.key, pageId: page.id };
    await signInAs(owner.id);

    expect((await addPageCommentAction({ ...scope, bodyText: "" })).ok).toBe(false);
    const created = await addPageCommentAction({ ...scope, bodyText: "First" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const commentId = created.data.id;

    expect((await updatePageCommentAction({ ...scope, commentId, bodyText: "Edited" })).ok).toBe(true);
    expect((await togglePageCommentReactionAction({ ...scope, commentId, emoji: "👍" })).ok).toBe(true);
    expect((await pinPageCommentAction({ ...scope, commentId, pinned: true })).ok).toBe(true);
    expect((await resolvePageCommentAction({ ...scope, commentId, resolved: true })).ok).toBe(true);

    const listed = await listPageCommentsAction(scope);
    expect(listed.ok).toBe(true);
    // A pinned and resolved comment is hidden from the default page; it appears under closed.

    const closed = await listClosedPageCommentsAction(scope);
    expect(closed.ok).toBe(true);

    expect((await deletePageCommentAction({ ...scope, commentId })).ok).toBe(true);
  });
});
