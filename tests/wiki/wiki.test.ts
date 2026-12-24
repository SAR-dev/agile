import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { movePageAction } from "@/app/actions/wiki-pages";
import { createSpaceAction } from "@/app/actions/wiki-spaces";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { mentions, notifications } from "@/db/schema/notifications";
import { stars } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pagePermissions, pages, pageTicketRefs } from "@/db/schema/wiki";
import { statuses } from "@/db/schema/workspaces";
import { SEED_IDS } from "@/db/seed-ids";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { textFromJson, ticketRefsFromJson } from "@/lib/wiki/content";
import { discardDraft, getDraft, listDrafts, publish, publishDraft, saveDraft } from "@/lib/wiki/drafts";
import {
  addPageComment,
  deletePageComment,
  listClosedPageComments,
  listPageComments,
  resolvePageComment,
  togglePageCommentReaction,
  updatePageComment,
} from "@/lib/wiki/page-comments";
import { archivePage, createPage, duplicatePage, listTree, movePage, renamePage, restorePage } from "@/lib/wiki/pages";
import { getPage, listMyDrafts, recentPages, starredSpaceIds, ticketBacklinks } from "@/lib/wiki/read-model";
import { createTemplateSchema, publishSchema, saveDraftSchema } from "@/lib/wiki/schemas";
import { archiveSpace, createSpace, getSpace, listSpaces, removeSpaceMember, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
import { createTemplate, createTemplateFromPage, deleteTemplate, listTemplates, updateTemplate } from "@/lib/wiki/templates";
import { getVersion, listVersions, restoreVersion } from "@/lib/wiki/versions";
import { resetTestDb, testDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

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
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  });
  const space = await createSpace(ctx(owner, "owner"), workspace.id, { key: "ENG", name: "Engineering" });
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
    const created = await createSpace(ctx(owner, "owner"), workspace.id, { key: "PROD", name: "Product", description: null });
    expect(created.key).toBe("PROD");
    await expect(createSpace(ctx(owner, "owner"), workspace.id, { key: "PROD", name: "Dup" })).rejects.toThrow(ValidationError);
    await expect(createSpace(ctx(member, "member"), workspace.id, { key: "OPS", name: "Ops" })).rejects.toThrow(ForbiddenError);
  });

  it("resolves effective access: owner admin, member row overrides, default otherwise", async () => {
    const { owner, member, viewer, workspace, space, ctx } = await setup();
    await setSpaceMember(ctx(owner, "owner"), workspace.id, space.key, member.id, "edit");
    await setSpaceMember(ctx(owner, "owner"), workspace.id, space.key, viewer.id, "view");

    const ownerSpace = await getSpace(ctx(owner, "owner"), workspace.id, space.key);
    expect(ownerSpace.access).toBe("admin");
    expect(ownerSpace.members).toHaveLength(2);
    expect(ownerSpace.members.map((row) => row.access).sort()).toEqual(["edit", "view"]);

    expect((await getSpace(ctx(member, "member"), workspace.id, space.key)).access).toBe("edit");
    expect((await getSpace(ctx(viewer, "member"), workspace.id, space.key)).access).toBe("view");
  });

  it("listSpaces hides archived spaces and reports page counts", async () => {
    const { ownerCtx, workspace, space } = await setup();
    await createPage(ownerCtx, workspace.id, space.key, { title: "One", parentId: null });
    const listed = await listSpaces(ownerCtx, workspace.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.key).toBe(space.key);
    expect(listed[0]?.pageCount).toBe(1);

    await archiveSpace(ownerCtx, workspace.id, space.key);
    expect(await listSpaces(ownerCtx, workspace.id)).toHaveLength(0);
    await expect(
      listSpaces({ userId: "x", memberships: new Map(), projectRoles: new Map(), restrictedProjects: new Set() }, workspace.id),
    ).rejects.toThrow(NotFoundError);
  });

  it("only space admins can change settings or membership", async () => {
    const { owner, member, viewer, workspace, space, ctx } = await setup();
    const adminCtx = ctx(owner, "owner");
    await setSpaceMember(adminCtx, workspace.id, space.key, member.id, "edit");
    const editorCtx = ctx(member, "member");
    const viewerCtx = ctx(viewer, "member");

    await expect(updateSpace(editorCtx, workspace.id, space.key, { name: "Renamed" })).rejects.toThrow(ForbiddenError);
    await expect(updateSpace(viewerCtx, workspace.id, space.key, { name: "Nope" })).rejects.toThrow(ForbiddenError);
    await expect(setSpaceMember(viewerCtx, workspace.id, space.key, viewer.id, "edit")).rejects.toThrow(ForbiddenError);
    await expect(setSpaceMember(adminCtx, workspace.id, space.key, "00000000-0000-4000-8000-000000000000", "view")).rejects.toThrow(
      NotFoundError,
    );

    await removeSpaceMember(adminCtx, workspace.id, space.key, member.id);
    const detail = await getSpace(adminCtx, workspace.id, space.key, "space:access");
    expect(detail.members).toHaveLength(0);
  });

  it("outsiders cannot see the space at all", async () => {
    const { outsiderCtx, workspace, space } = await setup();
    await expect(getSpace(outsiderCtx, workspace.id, space.key)).rejects.toThrow(NotFoundError);
  });
});

describe("page tree", () => {
  it("creates, lists and renames pages; view-only cannot create", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const created = await createPage(ownerCtx, workspace.id, space.key, { title: "Home", parentId: null });
    const child = await createPage(ownerCtx, workspace.id, space.key, { title: "Sub", parentId: created.id });

    const tree = await listTree(ownerCtx, workspace.id, space.key);
    expect(tree).toHaveLength(2);
    expect(tree.map((row) => [row.title, row.versionNumber, row.archived])).toEqual([
      ["Home", null, false],
      ["Sub", null, false],
    ]);
    expect(tree[1]?.parentId).toBe(created.id);

    await renamePage(ownerCtx, workspace.id, space.key, child.id, "Subpage");
    expect((await listTree(ownerCtx, workspace.id, space.key))[1]?.title).toBe("Subpage");

    await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    await expect(createPage(ctx(viewer, "member"), workspace.id, space.key, { title: "Nope" })).rejects.toThrow(ForbiddenError);
  });

  it("rejects a parent from another space", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const other = await createSpace(ownerCtx, workspace.id, { key: "OPS", name: "Ops" });
    const foreign = await createPage(ownerCtx, workspace.id, other.key, { title: "Foreign" });
    await expect(createPage(ownerCtx, workspace.id, space.key, { title: "Bad child", parentId: foreign.id })).rejects.toThrow(
      NotFoundError,
    );
  });

  it("moves pages between parents and reorders with a cycle check", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const root = await createPage(ownerCtx, workspace.id, space.key, { title: "Root" });
    const a = await createPage(ownerCtx, workspace.id, space.key, { title: "A" });
    const b = await createPage(ownerCtx, workspace.id, space.key, { title: "B" });

    await movePage(ownerCtx, workspace.id, space.key, b.id, { parentId: null, beforeId: a.id });
    let tree = await listTree(ownerCtx, workspace.id, space.key);
    expect(tree.map((row) => row.title)).toEqual(["Root", "B", "A"]);

    await movePage(ownerCtx, workspace.id, space.key, b.id, { parentId: a.id, beforeId: null });
    tree = await listTree(ownerCtx, workspace.id, space.key);
    expect(tree.find((row) => row.id === b.id)?.parentId).toBe(a.id);

    // Nest A under Root so that A (and its child B) are in Root's subtree.
    await movePage(ownerCtx, workspace.id, space.key, a.id, { parentId: root.id, beforeId: null });

    await expect(movePage(ownerCtx, workspace.id, space.key, root.id, { parentId: root.id, beforeId: null })).rejects.toThrow(
      ValidationError,
    );
    await expect(movePage(ownerCtx, workspace.id, space.key, root.id, { parentId: a.id, beforeId: null })).rejects.toThrow(ValidationError);
    await expect(movePage(ownerCtx, workspace.id, space.key, a.id, { parentId: b.id, beforeId: null })).rejects.toThrow(ValidationError);
    await expect(
      movePage(ownerCtx, workspace.id, space.key, b.id, { parentId: null, beforeId: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toThrow(ValidationError);
  });

  it("archives and restores pages", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Old" });
    await archivePage(ownerCtx, workspace.id, space.key, page.id);
    expect((await listTree(ownerCtx, workspace.id, space.key)).find((row) => row.id === page.id)?.archived).toBe(true);
    await restorePage(ownerCtx, workspace.id, space.key, page.id);
    expect((await listTree(ownerCtx, workspace.id, space.key)).find((row) => row.id === page.id)?.archived).toBe(false);
  });

  it("duplicates a single page with published content, sibling order and grants", async () => {
    const { owner, member, viewer, workspace, space, ctx, outsiderCtx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const viewerCtx = ctx(viewer, "member");
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Playbook body" }] }] };

    const source = await createPage(ownerCtx, workspace.id, space.key, { title: "Playbook", parentId: null });
    const next = await createPage(ownerCtx, workspace.id, space.key, { title: "Next", parentId: null });
    const child = await createPage(ownerCtx, workspace.id, space.key, { title: "Child", parentId: source.id });
    await publish(ownerCtx, workspace.id, space.key, source.id, {
      title: "Playbook",
      message: null,
      baseVersionId: null,
      contentJson: doc,
    });

    const copy = await duplicatePage(ownerCtx, workspace.id, space.key, source.id);
    expect(copy.title).toBe("Playbook (copy)");

    // The copy lands directly after the source among root siblings; children stay behind.
    const rootTitles = (await listTree(ownerCtx, workspace.id, space.key)).filter((row) => row.parentId === null).map((row) => row.title);
    expect(rootTitles).toEqual(["Playbook", "Playbook (copy)", "Next"]);
    const tree = await listTree(ownerCtx, workspace.id, space.key);
    expect(tree.find((row) => row.id === copy.id)?.parentId).toBeNull();
    expect(tree.filter((row) => row.parentId === source.id).map((row) => row.id)).toEqual([child.id]);
    expect(tree.find((row) => row.id === next.id)?.title).toBe("Next");

    const copied = await getPage(ownerCtx, workspace.id, space.key, copy.id);
    expect(copied.contentJson).toEqual(doc);
    expect(copied.versionNumber).toBe(1);

    // An unpublished source duplicates as an empty page.
    const draftOnly = await createPage(ownerCtx, workspace.id, space.key, { title: "Draft only", parentId: null });
    const emptyCopy = await duplicatePage(ownerCtx, workspace.id, space.key, draftOnly.id);
    const emptyView = await getPage(ownerCtx, workspace.id, space.key, emptyCopy.id);
    expect(emptyView.contentJson).toBeNull();
    expect(emptyView.versionNumber).toBeNull();

    // Restricted sources keep their posture: view-only grant holders cannot
    // duplicate, and the copy carries the same grants.
    const secret = await createPage(ownerCtx, workspace.id, space.key, { title: "Secret", parentId: null });
    await db.update(pages).set({ inheritSpaceAccess: false }).where(eq(pages.id, secret.id));
    await db.insert(pagePermissions).values({ pageId: secret.id, userId: viewer.id, access: "view" });
    await expect(duplicatePage(viewerCtx, workspace.id, space.key, secret.id)).rejects.toThrow(ForbiddenError);
    const secretCopy = await duplicatePage(ownerCtx, workspace.id, space.key, secret.id);
    expect((await getPage(viewerCtx, workspace.id, space.key, secretCopy.id)).title).toBe("Secret (copy)");
    await expect(getPage(memberCtx, workspace.id, space.key, secretCopy.id)).rejects.toThrow(ForbiddenError);

    // Long titles truncate to the 255-char column limit with the suffix intact.
    const long = await createPage(ownerCtx, workspace.id, space.key, { title: "x".repeat(255), parentId: null });
    const longCopy = await duplicatePage(ownerCtx, workspace.id, space.key, long.id);
    expect(longCopy.title).toHaveLength(255);
    expect(longCopy.title.endsWith(" (copy)")).toBe(true);

    await expect(duplicatePage(outsiderCtx, workspace.id, space.key, source.id)).rejects.toThrow(NotFoundError);
  });
});

describe("drafts, publish and versions", () => {
  const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

  it("drafts are per-user and invisible to others", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    await saveDraft(ownerCtx, workspace.id, space.key, page.id, { title: "Doc WIP", contentJson: doc("wip"), baseVersionId: null });
    const draft = await getDraft(ownerCtx, workspace.id, space.key, page.id);
    expect(draft).toMatchObject({ title: "Doc WIP", baseVersionId: null });

    expect(await getDraft(ctx(member, "member"), workspace.id, space.key, page.id)).toBeNull();

    await discardDraft(ownerCtx, workspace.id, space.key, page.id);
    expect(await getDraft(ownerCtx, workspace.id, space.key, page.id)).toBeNull();
  });

  it("publish creates versions, merges stale bases, and flags same-block conflicts", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    const first = await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("v1"),
      baseVersionId: null,
    });
    expect(first).toMatchObject({ versionNumber: 1, conflict: false });
    const v1 = (await listVersions(ownerCtx, workspace.id, space.key, page.id)).versions[0];

    // Member publishes on top of v1: no conflict.
    const second = await publish(memberCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("v2 by member"),
      message: "member change",
      baseVersionId: v1.id,
    });
    expect(second).toMatchObject({ versionNumber: 2, conflict: false });

    // Owner still based on v1 and edited the same paragraph: three-way merge
    // keeps both versions inside a conflict panel instead of overwriting.
    const third = await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("v3 by owner"),
      baseVersionId: v1.id,
    });
    expect(third).toMatchObject({ versionNumber: 3, conflict: true, conflictBlocks: 1 });
    const merged = (await getVersion(ownerCtx, workspace.id, space.key, page.id, 3)).contentJson as {
      content: { type: string }[];
    };
    expect(merged.content[0]?.type).toBe("panel");
    const mergedText = JSON.stringify(merged);
    expect(mergedText).toContain("v2 by member");
    expect(mergedText).toContain("v3 by owner");

    // The publisher keeps a draft seeded with the merge and a backup of their
    // own pre-merge document, so "Overwrite" works even after a reload.
    const kept = await getDraft(ownerCtx, workspace.id, space.key, page.id);
    expect(kept?.premergeContentJson).toEqual(doc("v3 by owner"));
    expect(JSON.stringify(kept?.contentJson)).toContain("v2 by member");
    const v3 = (await listVersions(ownerCtx, workspace.id, space.key, page.id)).versions[0];
    expect(kept?.baseVersionId).toBe(v3?.id);

    // Overwrite republishes the original document and clears the draft.
    const forced = await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: kept?.premergeContentJson as Record<string, unknown>,
      baseVersionId: kept?.baseVersionId ?? null,
      force: true,
    });
    expect(forced).toMatchObject({ versionNumber: 4 });
    expect((await getVersion(ownerCtx, workspace.id, space.key, page.id, 4)).contentJson).toEqual(doc("v3 by owner"));
    expect(await getDraft(ownerCtx, workspace.id, space.key, page.id)).toBeNull();
  });

  it("merges non-overlapping stale edits cleanly (git-like publish)", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const multi = (...texts: string[]) => ({ type: "doc", content: texts.map(para) });
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: multi("alpha", "beta", "gamma"),
      baseVersionId: null,
    });
    const v1 = (await listVersions(ownerCtx, workspace.id, space.key, page.id)).versions[0];

    await publish(memberCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: multi("alpha member", "beta", "gamma"),
      baseVersionId: v1?.id,
    });
    const merged = await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: multi("alpha", "beta", "gamma owner"),
      baseVersionId: v1?.id,
    });
    expect(merged).toMatchObject({ versionNumber: 3, conflict: false, conflictBlocks: 0 });
    const stored = JSON.stringify((await getVersion(ownerCtx, workspace.id, space.key, page.id, 3)).contentJson);
    expect(stored).toContain("alpha member");
    expect(stored).toContain("gamma owner");
  });

  it("never silently overwrites when the incoming publish has no base but the page already has a version", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await publish(ownerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: doc("v1"), baseVersionId: null });
    const stale = await publish(memberCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("member without base"),
      baseVersionId: null,
    });
    expect(stale).toMatchObject({ versionNumber: 2, conflict: true });
  });

  it("publishes another user's draft by merging it into the current version", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const multi = (...texts: string[]) => ({ type: "doc", content: texts.map(para) });
    await publish(ownerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: multi("alpha", "beta"), baseVersionId: null });
    const v1 = (await listVersions(ownerCtx, workspace.id, space.key, page.id)).versions[0];

    await saveDraft(memberCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: multi("alpha", "beta from member draft"),
      baseVersionId: v1?.id,
    });
    // Owner publishes a different paragraph meanwhile.
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: multi("alpha owner", "beta"),
      baseVersionId: v1?.id,
    });

    const drafts = await listDrafts(ownerCtx, workspace.id, space.key, page.id);
    expect(drafts.map((draft) => draft.authorId)).toEqual([member.id]);

    const published = await publishDraft(ownerCtx, workspace.id, space.key, page.id, member.id);
    expect(published).toMatchObject({ versionNumber: 3, conflict: false });
    const stored = JSON.stringify((await getVersion(ownerCtx, workspace.id, space.key, page.id, 3)).contentJson);
    expect(stored).toContain("alpha owner");
    expect(stored).toContain("beta from member draft");
    expect(await listDrafts(ownerCtx, workspace.id, space.key, page.id)).toHaveLength(0);
    const version3 = await getVersion(ownerCtx, workspace.id, space.key, page.id, 3);
    expect(version3.authorId).toBe(member.id);
    expect(version3.message).toContain("published by");
  });

  it("publish clears the author's draft and stores searchable text", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await saveDraft(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("draft text"),
      baseVersionId: null,
    });
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("published text"),
      baseVersionId: null,
    });
    expect(await getDraft(ownerCtx, workspace.id, space.key, page.id)).toBeNull();

    const [row] = await testDb.select({ text: pages.contentText }).from(pages).where(eq(pages.id, page.id));
    expect(row.text).toBe("published text");
  });

  it("lists versions newest first, gets a version, and restores it as a new version", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await publish(ownerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: doc("one"), baseVersionId: null });
    await publish(ownerCtx, workspace.id, space.key, page.id, { title: "Doc v2", contentJson: doc("two"), baseVersionId: null });

    const { versions } = await listVersions(ownerCtx, workspace.id, space.key, page.id);
    expect(versions.map((row) => [row.versionNumber, row.title, row.author])).toEqual([
      [2, "Doc v2", owner.name],
      [1, "Doc", owner.name],
    ]);
    await expect(getVersion(ownerCtx, workspace.id, space.key, page.id, 99)).rejects.toThrow(NotFoundError);

    const restored = await restoreVersion(ownerCtx, workspace.id, space.key, page.id, 1);
    expect(restored).toEqual({ versionNumber: 3, conflict: false });
    const current = await getVersion(ownerCtx, workspace.id, space.key, page.id, 3);
    expect(current.contentJson).toEqual(doc("one"));
    expect(current.message).toBe("Restored version 1");
  });

  it("view-only cannot draft or publish", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    const viewerCtx = ctx(viewer, "member");

    await expect(saveDraft(viewerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: doc("nope") })).rejects.toThrow(
      ForbiddenError,
    );
    await expect(
      publish(viewerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: doc("nope"), baseVersionId: null }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("page comments", () => {
  it("page-level and anchored comments with replies; view-only can comment", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");

    const root = await addPageComment(ctx(viewer, "member"), workspace.id, space.key, page.id, {
      bodyText: "Is this right?",
      anchor: { from: 0, to: 12, quote: "Is this right" },
    });
    expect(root.anchor).toEqual({ from: 0, to: 12, quote: "Is this right" });
    expect(root.resolved).toBe(false);

    const reply = await addPageComment(ownerCtx, workspace.id, space.key, page.id, {
      parentCommentId: root.id,
      bodyText: "Yes it is",
    });
    expect(reply.parentCommentId).toBe(root.id);
    await expect(addPageComment(ownerCtx, workspace.id, space.key, page.id, { parentCommentId: reply.id, bodyText: "no" })).rejects.toThrow(
      ValidationError,
    );

    const { roots } = await listPageComments(ownerCtx, workspace.id, space.key, page.id);
    expect(roots).toHaveLength(1);
    expect(roots[0]?.replies).toHaveLength(1);
    expect(roots[0]?.replies[0]?.author).toBe(owner.name);
  });

  it("toggles reactions per user and reports the count", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    const comment = await addPageComment(memberCtx, workspace.id, space.key, page.id, { bodyText: "nice" });

    await togglePageCommentReaction(memberCtx, workspace.id, space.key, page.id, comment.id, "👍");
    let tree = (await listPageComments(ownerCtx, workspace.id, space.key, page.id)).roots;
    expect(tree[0]?.reactions).toEqual([{ emoji: "👍", count: 1, reacted: undefined }]);

    await togglePageCommentReaction(ownerCtx, workspace.id, space.key, page.id, comment.id, "👍");
    tree = (await listPageComments(memberCtx, workspace.id, space.key, page.id)).roots;
    expect(tree[0]?.reactions).toMatchObject([{ emoji: "👍", count: 2, reacted: true }]);

    // Toggling the same emoji again removes this user's reaction only.
    await togglePageCommentReaction(memberCtx, workspace.id, space.key, page.id, comment.id, "👍");
    tree = (await listPageComments(memberCtx, workspace.id, space.key, page.id)).roots;
    expect(tree[0]?.reactions).toMatchObject([{ emoji: "👍", count: 1 }]);
  });

  it("pages root comments newest-first without repeating a row", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    for (const text of ["one", "two", "three"]) await addPageComment(ownerCtx, workspace.id, space.key, page.id, { bodyText: text });

    const first = await listPageComments(ownerCtx, workspace.id, space.key, page.id, { limit: 2 });
    expect(first.roots.map((comment) => comment.bodyText)).toEqual(["three", "two"]);
    expect(first.nextCursor).toBeTruthy();

    const second = await listPageComments(ownerCtx, workspace.id, space.key, page.id, { limit: 2, cursor: first.nextCursor });
    expect(second.roots.map((comment) => comment.bodyText)).toEqual(["one"]);
    expect(second.nextCursor).toBeNull();
  });

  it("rejects comment attachment ids that do not belong to the page", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    await expect(
      addPageComment(ownerCtx, workspace.id, space.key, page.id, { bodyText: "x", attachmentIds: [randomUUID()] }),
    ).rejects.toThrow(NotFoundError);

    // A real attachment, but one that belongs to another page.
    const other = await createPage(ownerCtx, workspace.id, space.key, { title: "Other" });
    const [row] = await testDb
      .insert(attachments)
      .values({
        workspaceId: workspace.id,
        uploaderId: owner.id,
        pageId: other.id,
        filename: "a.png",
        mimeType: "image/png",
        sizeBytes: 1,
        storageKey: `${workspace.id}/pages/${other.id}/a.png`,
        status: "ready",
      })
      .returning({ id: attachments.id });
    await expect(addPageComment(ownerCtx, workspace.id, space.key, page.id, { bodyText: "x", attachmentIds: [row.id] })).rejects.toThrow(
      NotFoundError,
    );

    // On the page the file actually belongs to, the same id is accepted.
    const comment = await addPageComment(ownerCtx, workspace.id, space.key, other.id, { bodyText: "x", attachmentIds: [row.id] });
    expect(comment.id).toBeDefined();
  });

  it("notifies mentions, the parent author, and the page creator", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const mia = await createUser({ name: "Mia" });
    await createMembership({ workspaceId: workspace.id, userId: mia.id, role: "member" });
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    const root = await addPageComment(memberCtx, workspace.id, space.key, page.id, { bodyText: "@Mia please look" });
    const reply = await addPageComment(ownerCtx, workspace.id, space.key, page.id, { parentCommentId: root.id, bodyText: "ok" });

    const rows = await testDb
      .select({
        userId: notifications.userId,
        type: notifications.type,
        pageId: notifications.pageId,
        pageCommentId: notifications.pageCommentId,
      })
      .from(notifications)
      .where(eq(notifications.workspaceId, workspace.id));
    const by = (userId: string, type: string) => rows.filter((row) => row.userId === userId && row.type === type);
    expect(by(mia.id, "mentioned")).toHaveLength(1);
    expect(by(owner.id, "page_commented")).toHaveLength(1);
    expect(by(member.id, "replied")).toHaveLength(1);
    // The author is never notified about their own comment.
    expect(by(member.id, "page_commented")).toHaveLength(0);
    expect(rows.every((row) => row.pageId === page.id && row.pageCommentId !== null)).toBe(true);
    expect(rows.filter((row) => row.type === "replied")).toHaveLength(1);
    expect(rows.filter((row) => row.type === "replied")[0]?.pageCommentId).toBe(reply.id);

    const mentionRows = await testDb
      .select({ sourceId: mentions.sourceId, userId: mentions.userId })
      .from(mentions)
      .where(and(eq(mentions.sourceType, "page_comment"), eq(mentions.userId, mia.id)));
    expect(mentionRows).toEqual([{ sourceId: root.id, userId: mia.id }]);
  });

  it("only the author edits; the author or a space admin deletes; resolving is top-level only", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    const comment = await addPageComment(memberCtx, workspace.id, space.key, page.id, { bodyText: "first" });
    await expect(
      updatePageComment(ownerCtx, workspace.id, space.key, page.id, comment.id, { bodyText: "nope", bodyJson: null }),
    ).rejects.toThrow(ForbiddenError);

    const edited = await updatePageComment(memberCtx, workspace.id, space.key, page.id, comment.id, {
      bodyText: "first, edited",
      bodyJson: null,
    });
    expect(edited.editedAt).not.toBeNull();

    await expect(deletePageComment(ownerCtx, workspace.id, space.key, page.id, comment.id)).resolves.toBeUndefined();
    expect((await listPageComments(ownerCtx, workspace.id, space.key, page.id)).roots).toHaveLength(0);

    const second = await addPageComment(memberCtx, workspace.id, space.key, page.id, { bodyText: "second" });
    const reply = await addPageComment(ownerCtx, workspace.id, space.key, page.id, { parentCommentId: second.id, bodyText: "r" });
    await expect(resolvePageComment(ownerCtx, workspace.id, space.key, page.id, reply.id, true)).rejects.toThrow(ValidationError);
    await resolvePageComment(memberCtx, workspace.id, space.key, page.id, second.id, true);
    expect((await listPageComments(ownerCtx, workspace.id, space.key, page.id)).roots).toHaveLength(0);
    expect((await listClosedPageComments(ownerCtx, workspace.id, space.key, page.id)).roots[0]?.resolved).toBe(true);
    await resolvePageComment(ownerCtx, workspace.id, space.key, page.id, second.id, false);
    expect((await listPageComments(ownerCtx, workspace.id, space.key, page.id)).roots[0]?.resolved).toBe(false);
  });
});

describe("templates", () => {
  it("lists the seeded built-ins first; only the owner creates workspace templates", async () => {
    const { owner, member, workspace, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");

    const listed = await listTemplates(ownerCtx, workspace.id);
    // All six built-ins seeded by the 0003 migration (fresh-install state);
    // the test DB reseeds from that same file after each truncate.
    expect(listed.map((t) => t.name)).toEqual([
      "Decision record",
      "How-to guide",
      "Meeting notes",
      "Release notes",
      "Spec",
      "Sprint retro",
    ]);
    expect(listed.every((t) => t.isBuiltin)).toBe(true);

    await expect(
      createTemplate(ctx(member, "member"), workspace.id, { name: "Custom", description: null, contentJson: null }),
    ).rejects.toThrow(ForbiddenError);

    const created = await createTemplate(ownerCtx, workspace.id, {
      name: "Release notes",
      description: "Per release",
      contentJson: null,
    });
    expect(created.isBuiltin).toBe(false);

    const again = await listTemplates(ownerCtx, workspace.id);
    expect(again).toHaveLength(7);
    expect(again.map((t) => t.isBuiltin)).toEqual([true, true, true, true, true, true, false]);
    expect(again[6]?.name).toBe(created.name);
  });

  it("updates and deletes workspace templates (owner only, built-ins immutable)", async () => {
    const { member, workspace, ctx, ownerCtx } = await setup();
    const memberCtx = ctx(member, "member");
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello template" }] }] };
    const created = await createTemplate(ownerCtx, workspace.id, { name: "Draft notes", description: null, contentJson: null });

    const updated = await updateTemplate(ownerCtx, workspace.id, created.id, {
      name: "Meeting agenda",
      description: "Weekly",
      contentJson: doc,
    });
    expect(updated).toMatchObject({ name: "Meeting agenda", description: "Weekly", contentJson: doc });
    // A partial update leaves the other fields untouched.
    const renamed = await updateTemplate(ownerCtx, workspace.id, created.id, { name: "Agenda" });
    expect(renamed).toMatchObject({ name: "Agenda", description: "Weekly", contentJson: doc });

    await expect(updateTemplate(memberCtx, workspace.id, created.id, { name: "Nope" })).rejects.toThrow(ForbiddenError);
    await expect(deleteTemplate(memberCtx, workspace.id, created.id)).rejects.toThrow(ForbiddenError);

    const builtin = (await listTemplates(ownerCtx, workspace.id)).find((t) => t.isBuiltin);
    if (!builtin) throw new Error("expected a built-in template");
    await expect(updateTemplate(ownerCtx, workspace.id, builtin.id, { name: "Rewritten" })).rejects.toThrow(NotFoundError);
    await expect(deleteTemplate(ownerCtx, workspace.id, builtin.id)).rejects.toThrow(NotFoundError);

    // Another workspace cannot reach this template at all.
    const other = await createWorkspace({ ownerId: member.id });
    await expect(updateTemplate(ownerCtx, other.id, created.id, { name: "Nope" })).rejects.toThrow(NotFoundError);

    expect(await deleteTemplate(ownerCtx, workspace.id, created.id)).toEqual({ id: created.id });
    expect((await listTemplates(ownerCtx, workspace.id)).some((t) => t.id === created.id)).toBe(false);
    expect((await listTemplates(ownerCtx, workspace.id)).every((t) => t.isBuiltin)).toBe(true);
  });

  it("saves a page's current content as a template (owner + page editor only)", async () => {
    const { workspace, space, memberCtx, outsiderCtx, ownerCtx } = await setup();
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Playbook" });
    const doc = { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Playbook" }] }] };

    const saved = await createTemplateFromPage(ownerCtx, workspace.id, space.key, page.id, {
      name: "Playbook starter",
      description: "From the playbook page",
      contentJson: doc,
    });
    expect(saved).toMatchObject({ name: "Playbook starter", isBuiltin: false, contentJson: doc });
    expect((await listTemplates(ownerCtx, workspace.id)).some((t) => t.id === saved.id)).toBe(true);

    await expect(
      createTemplateFromPage(memberCtx, workspace.id, space.key, page.id, { name: "Member copy", description: null, contentJson: doc }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      createTemplateFromPage(outsiderCtx, workspace.id, space.key, page.id, {
        name: "Outsider copy",
        description: null,
        contentJson: doc,
      }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("ticket refs and backlinks", () => {
  async function pageWithRefs(ownerCtx: Ctx, workspaceId: string, spaceKey: string) {
    const project = await createProject({ workspaceId, key: "ENG" });
    const ticket = await createTicket({ projectId: project.id, number: 42, reporterId: ownerCtx.userId, title: "Fix login" });
    const page = await createPage(ownerCtx, workspaceId, spaceKey, { title: "Status" });
    await publish(ownerCtx, workspaceId, spaceKey, page.id, {
      title: "Status",
      message: null,
      baseVersionId: null,
      contentJson: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "ticket", attrs: { projectKey: "eng", number: 42 } },
              { type: "text", text: "ENG-42", marks: [{ type: "link", attrs: { href: "/tickets/ENG-42" } }] },
              { type: "ticket", attrs: { projectKey: "OPS", number: 9 } },
            ],
          },
        ],
      },
    });
    return { ticket, page };
  }

  it("recognises an ticket link stored as a TipTap mark", () => {
    const refs = ticketRefsFromJson({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "ENG-42", marks: [{ type: "link", attrs: { href: "/tickets/ENG-42" } }] },
            { type: "text", text: " and a normal ", marks: [{ type: "bold" }] },
            { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.test" } }] },
          ],
        },
      ],
    });
    expect(refs).toEqual([{ projectKey: "ENG", number: 42 }]);
  });

  it("ignores malformed link marks instead of throwing", () => {
    const throwingAttrs = {
      get href(): string {
        throw new Error("Cannot access href on the server");
      },
    };
    const refs = ticketRefsFromJson({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "no attrs", marks: [{ type: "link" }] },
            { type: "text", text: "throwing", marks: [{ type: "link", attrs: throwingAttrs }] },
          ],
        },
      ],
    });
    expect(refs).toEqual([]);
  });

  it("publish records refs from chips and links, dedupes them, and drops unresolved keys", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const { ticket, page } = await pageWithRefs(ownerCtx, workspace.id, space.key);

    const refs = await testDb.select({ ticketId: pageTicketRefs.ticketId }).from(pageTicketRefs).where(eq(pageTicketRefs.pageId, page.id));
    // Chip and link point at the same ticket; OPS-9 does not exist in this workspace.
    expect(refs).toEqual([{ ticketId: ticket.id }]);
  });

  it("re-publishing without refs clears them", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const { page } = await pageWithRefs(ownerCtx, workspace.id, space.key);

    const [version] = (await listVersions(ownerCtx, workspace.id, space.key, page.id)).versions;
    expect(version).toBeDefined();
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Status",
      message: null,
      baseVersionId: version?.id ?? null,
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "plain" }] }] },
    });

    const refs = await testDb.select({ ticketId: pageTicketRefs.ticketId }).from(pageTicketRefs).where(eq(pageTicketRefs.pageId, page.id));
    expect(refs).toHaveLength(0);
  });

  it("backlinks are workspace-scoped, follow page access, and skip archived pages", async () => {
    const { owner, viewer, outsider, workspace, otherWorkspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const { ticket, page } = await pageWithRefs(ownerCtx, workspace.id, space.key);

    expect(await ticketBacklinks(ownerCtx, workspace.id, ticket.id)).toEqual([{ pageId: page.id, spaceKey: "ENG", title: "Status" }]);
    // A plain member with view access can still see the backlink.
    await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    expect(await ticketBacklinks(ctx(viewer, "member"), workspace.id, ticket.id)).toHaveLength(1);

    // Outside the workspace the ticket is not found (existence not revealed).
    await expect(ticketBacklinks(ctx(outsider, "owner", otherWorkspace.id), workspace.id, ticket.id)).rejects.toThrow(NotFoundError);
    await expect(ticketBacklinks(ownerCtx, workspace.id, randomUUID())).rejects.toThrow(NotFoundError);

    // Archived pages do not backlink.
    await archivePage(ownerCtx, workspace.id, space.key, page.id);
    expect(await ticketBacklinks(ownerCtx, workspace.id, ticket.id)).toHaveLength(0);
    await restorePage(ownerCtx, workspace.id, space.key, page.id);
    expect(await ticketBacklinks(ownerCtx, workspace.id, ticket.id)).toHaveLength(1);

    // Without space access the page is hidden even from a workspace member.
    await updateSpace(ownerCtx, workspace.id, space.key, { defaultAccess: "none" });
    await removeSpaceMember(ownerCtx, workspace.id, space.key, viewer.id);
    expect(await ticketBacklinks(ctx(viewer, "member"), workspace.id, ticket.id)).toHaveLength(0);
    expect(await ticketBacklinks(ownerCtx, workspace.id, ticket.id)).toHaveLength(1);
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

    const pageA = await createPage(ownerCtx, workspace.id, space.key, { title: "A" });
    const pageB = await createPage(ownerCtx, workspace.id, space.key, { title: "B" });
    const moved = await movePageAction({
      workspaceId: workspace.id,
      spaceKey: space.key,
      pageId: pageB.id,
      parentId: null,
      beforeId: pageA.id,
    });
    expect(moved.ok).toBe(true);
    const tree = await listTree(ownerCtx, workspace.id, space.key);
    expect(tree.map((row) => row.title)).toEqual(["B", "A"]);
  });
});

describe("page view reads", () => {
  it("getPage returns the current version, editor, ancestors, and canEdit", async () => {
    const { owner, member, viewer, workspace, space, ctx, outsiderCtx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const parent = await createPage(ownerCtx, workspace.id, space.key, { title: "Parent" });
    const child = await createPage(ownerCtx, workspace.id, space.key, { title: "Child", parentId: parent.id });
    const published = await publish(ownerCtx, workspace.id, space.key, child.id, {
      title: "Child",
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }] },
      message: null,
      baseVersionId: null,
    });
    expect(published.versionNumber).toBe(1);

    const view = await getPage(ownerCtx, workspace.id, space.key, child.id);
    expect(view.title).toBe("Child");
    expect(view.versionNumber).toBe(1);
    expect(view.contentText).toContain("Hello world");
    expect(view.editor?.name).toBe(owner.name);
    expect(view.canEdit).toBe(true);
    expect(view.ancestors).toEqual([{ id: parent.id, title: "Parent" }]);
    expect(view.hasDraft).toBe(false);

    // The space default is "edit"; a view-only member row must drop edit rights.
    await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    const viewerView = await getPage(ctx(viewer, "member"), workspace.id, space.key, child.id);
    expect(viewerView.canEdit).toBe(false);
    expect((await getPage(ctx(member, "member"), workspace.id, space.key, child.id)).canEdit).toBe(true);
    await expect(getPage(outsiderCtx, workspace.id, space.key, child.id)).rejects.toThrow(NotFoundError);
  });

  it("getPage surfaces referenced tickets with live status", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const project = await createProject({ workspaceId: workspace.id, key: "ENG", name: "Engineering" });
    const ticket = await createTicket({ projectId: project.id, reporterId: owner.id, title: "Ship the wiki" });
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Ref page" });
    await publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Ref page",
      contentJson: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "ticket", attrs: { projectKey: "ENG", number: ticket.number } }] }],
      },
      message: null,
      baseVersionId: null,
    });

    const view = await getPage(ownerCtx, workspace.id, space.key, page.id);
    expect(view.ticketRefs).toEqual([{ projectKey: "ENG", number: ticket.number }]);
    expect(view.tickets).toHaveLength(1);
    expect(view.tickets[0]).toMatchObject({ key: `ENG-${ticket.number}`, status: "todo" });

    const [doneStatus] = await db
      .select({ id: statuses.id })
      .from(statuses)
      .where(and(eq(statuses.workspaceId, workspace.id), eq(statuses.key, "done")))
      .limit(1);
    await db
      .update(tickets)
      .set({ statusId: doneStatus?.id ?? "" })
      .where(eq(tickets.id, ticket.id));
    expect((await getPage(ownerCtx, workspace.id, space.key, page.id)).tickets[0]?.status).toBe("done");
  });

  it("recentPages orders by update time, skips archived, and respects space access", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const a = await createPage(ownerCtx, workspace.id, space.key, { title: "A" });
    const prod = await createSpace(ownerCtx, workspace.id, { key: "PROD", name: "Product" });
    await createPage(ownerCtx, workspace.id, prod.key, { title: "B" });
    await db.update(pages).set({ updatedAt: now() }).where(eq(pages.id, a.id));

    const recent = await recentPages(ownerCtx, workspace.id, 10);
    expect(recent.map((row) => row.title)).toEqual(["A", "B"]);
    expect(recent[0]?.spaceKey).toBe(space.key);
    expect(recent[0]?.editorName).toBeNull();

    const archivedPage = await createPage(ownerCtx, workspace.id, space.key, { title: "Z" });
    await db.update(pages).set({ updatedAt: now() }).where(eq(pages.id, archivedPage.id));
    await archivePage(ownerCtx, workspace.id, space.key, archivedPage.id);
    expect((await recentPages(ownerCtx, workspace.id, 10)).map((row) => row.title)).not.toContain("Z");

    await updateSpace(ownerCtx, workspace.id, prod.key, { defaultAccess: "none" });
    expect((await recentPages(ownerCtx, workspace.id, 10)).map((row) => row.title)).toContain("B");
    expect((await recentPages(ctx(viewer, "member"), workspace.id, 10)).map((row) => row.title)).toEqual(["A"]);
  });

  it("listMyDrafts returns only the caller's drafts", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Page" });
    await saveDraft(ctx(member, "member"), workspace.id, space.key, page.id, {
      title: "Draft title",
      contentJson: { type: "doc", content: [] },
      baseVersionId: null,
    });

    expect(await listMyDrafts(ownerCtx, workspace.id)).toHaveLength(0);
    const drafts = await listMyDrafts(ctx(member, "member"), workspace.id);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      pageId: page.id,
      spaceId: space.id,
      spaceKey: space.key,
      spaceName: space.name,
      pageTitle: "Page",
      draftTitle: "Draft title",
    });
    expect(typeof drafts[0]?.updatedAt).toBe("string");
  });

  it("starredSpaceIds lists only the caller's stars in the workspace", async () => {
    const { owner, outsider, workspace, otherWorkspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const outsiderCtx = ctx(outsider, "owner", otherWorkspace.id);
    const foreignSpace = await createSpace(outsiderCtx, otherWorkspace.id, { key: "FOO", name: "Foo" });

    await db.insert(stars).values({ userId: owner.id, targetType: "space", targetId: space.id });
    await db.insert(stars).values({ userId: owner.id, targetType: "space", targetId: foreignSpace.id });

    expect(await starredSpaceIds(ownerCtx, workspace.id)).toEqual([space.id]);
    await expect(starredSpaceIds(outsiderCtx, workspace.id)).rejects.toThrow(NotFoundError);
  });
});

describe("wiki content validation (golden rule 5)", () => {
  const scope = { workspaceId: SEED_IDS.owner, spaceKey: "ENG", pageId: SEED_IDS.member };
  const validDoc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }] };

  it("accepts a well-formed document for drafts, publish and templates", () => {
    expect(saveDraftSchema.safeParse({ ...scope, title: "Doc", contentJson: validDoc, baseVersionId: null }).success).toBe(true);
    expect(publishSchema.safeParse({ ...scope, title: "Doc", contentJson: validDoc, message: null, baseVersionId: null }).success).toBe(
      true,
    );
    expect(
      createTemplateSchema.safeParse({ workspaceId: scope.workspaceId, name: "T", description: null, contentJson: validDoc }).success,
    ).toBe(true);
    expect(
      createTemplateSchema.safeParse({ workspaceId: scope.workspaceId, name: "T", description: null, contentJson: null }).success,
    ).toBe(true);
  });

  it("rejects documents that are not a doc root and unsupported node or mark types", () => {
    expect(saveDraftSchema.safeParse({ ...scope, title: "Doc", contentJson: {}, baseVersionId: null }).success).toBe(false);
    const script = { type: "doc", content: [{ type: "script", content: [] }] };
    expect(publishSchema.safeParse({ ...scope, title: "Doc", contentJson: script, message: null, baseVersionId: null }).success).toBe(
      false,
    );
    const badMark = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "onClick" }] }] }],
    };
    expect(saveDraftSchema.safeParse({ ...scope, title: "Doc", contentJson: badMark, baseVersionId: null }).success).toBe(false);
  });

  it("rejects unsafe links, non-attachment images and oversized documents", () => {
    const badLink = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
      ],
    };
    expect(saveDraftSchema.safeParse({ ...scope, title: "Doc", contentJson: badLink, baseVersionId: null }).success).toBe(false);
    const badImage = { type: "doc", content: [{ type: "image", attrs: { src: "https://evil.test/x.png" } }] };
    expect(publishSchema.safeParse({ ...scope, title: "Doc", contentJson: badImage, message: null, baseVersionId: null }).success).toBe(
      false,
    );
    const huge = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(400_001) }] }] };
    expect(saveDraftSchema.safeParse({ ...scope, title: "Doc", contentJson: huge, baseVersionId: null }).success).toBe(false);
    const badTemplate = { type: "doc", content: [{ type: "script" }] };
    expect(
      createTemplateSchema.safeParse({ workspaceId: scope.workspaceId, name: "T", description: null, contentJson: badTemplate }).success,
    ).toBe(false);
  });

  it("accepts panels with a known kind and rejects unknown kinds", () => {
    const panel = {
      type: "doc",
      content: [
        { type: "panel", attrs: { kind: "warning" }, content: [{ type: "paragraph", content: [{ type: "text", text: "careful" }] }] },
      ],
    };
    expect(publishSchema.safeParse({ ...scope, title: "Doc", contentJson: panel, message: null, baseVersionId: null }).success).toBe(true);
    const badPanel = { type: "doc", content: [{ type: "panel", attrs: { kind: "bogus" }, content: [{ type: "paragraph" }] }] };
    expect(saveDraftSchema.safeParse({ ...scope, title: "Doc", contentJson: badPanel, baseVersionId: null }).success).toBe(false);
  });
});

describe("textFromJson with panels", () => {
  it("extracts panel paragraph text in document order", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "before" }] },
        {
          type: "panel",
          attrs: { kind: "info" },
          content: [
            { type: "paragraph", content: [{ type: "text", text: "panel one" }] },
            { type: "paragraph", content: [{ type: "text", text: "panel two" }] },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "after" }] },
      ],
    };
    expect(textFromJson(doc)).toBe("before\npanel one\npanel two\nafter");
  });
});
