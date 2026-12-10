import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { movePageAction } from "@/app/actions/wiki-pages";
import { createSpaceAction } from "@/app/actions/wiki-spaces";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { issues } from "@/db/schema/issues";
import { mentions, notifications } from "@/db/schema/notifications";
import { stars } from "@/db/schema/projects";
import { pageIssueRefs, pages } from "@/db/schema/wiki";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { issueRefsFromJson, textFromJson } from "@/lib/wiki/content";
import { createTemplateSchema, publishSchema, saveDraftSchema } from "@/lib/wiki/schemas";
import * as service from "@/lib/wiki/service";
import { createIssue } from "../factories/issues";
import { resetTestDb, testDb } from "../factories/test-db";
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
    expect(ownerSpace.members.map((row) => row.access).sort()).toEqual(["edit", "view"]);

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

describe("drafts, publish and versions", () => {
  const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

  it("drafts are per-user and invisible to others", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    await service.saveDraft(ownerCtx, workspace.id, space.key, page.id, { title: "Doc WIP", contentJson: doc("wip"), baseVersionId: null });
    const draft = await service.getDraft(ownerCtx, workspace.id, space.key, page.id);
    expect(draft).toMatchObject({ title: "Doc WIP", baseVersionId: null });

    expect(await service.getDraft(ctx(member, "member"), workspace.id, space.key, page.id)).toBeNull();

    await service.discardDraft(ownerCtx, workspace.id, space.key, page.id);
    expect(await service.getDraft(ownerCtx, workspace.id, space.key, page.id)).toBeNull();
  });

  it("publish creates versions and flags conflicts against the base version (LWW)", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    const first = await service.publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("v1"),
      baseVersionId: null,
    });
    expect(first).toEqual({ versionNumber: 1, conflict: false });
    const v1 = (await service.listVersions(ownerCtx, workspace.id, space.key, page.id))[0];

    // Member publishes on top of v1: no conflict.
    const second = await service.publish(memberCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("v2 by member"),
      message: "member change",
      baseVersionId: v1.id,
    });
    expect(second).toEqual({ versionNumber: 2, conflict: false });

    // Owner still based on v1: last write wins, but the conflict is flagged.
    const third = await service.publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("v3 by owner"),
      baseVersionId: v1.id,
    });
    expect(third).toEqual({ versionNumber: 3, conflict: true });
    expect((await service.getVersion(ownerCtx, workspace.id, space.key, page.id, 3)).contentJson).toEqual(doc("v3 by owner"));
  });

  it("publish clears the author's draft and stores searchable text", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await service.saveDraft(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("draft text"),
      baseVersionId: null,
    });
    await service.publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Doc",
      contentJson: doc("published text"),
      baseVersionId: null,
    });
    expect(await service.getDraft(ownerCtx, workspace.id, space.key, page.id)).toBeNull();

    const [row] = await testDb.select({ text: pages.contentText }).from(pages).where(eq(pages.id, page.id));
    expect(row.text).toBe("published text");
  });

  it("lists versions newest first, gets a version, and restores it as a new version", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await service.publish(ownerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: doc("one"), baseVersionId: null });
    await service.publish(ownerCtx, workspace.id, space.key, page.id, { title: "Doc v2", contentJson: doc("two"), baseVersionId: null });

    const versions = await service.listVersions(ownerCtx, workspace.id, space.key, page.id);
    expect(versions.map((row) => [row.versionNumber, row.title, row.author])).toEqual([
      [2, "Doc v2", owner.name],
      [1, "Doc", owner.name],
    ]);
    await expect(service.getVersion(ownerCtx, workspace.id, space.key, page.id, 99)).rejects.toThrow(NotFoundError);

    const restored = await service.restoreVersion(ownerCtx, workspace.id, space.key, page.id, 1);
    expect(restored).toEqual({ versionNumber: 3, conflict: false });
    const current = await service.getVersion(ownerCtx, workspace.id, space.key, page.id, 3);
    expect(current.contentJson).toEqual(doc("one"));
    expect(current.message).toBe("Restored version 1");
  });

  it("view-only cannot draft or publish", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await service.setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    const viewerCtx = ctx(viewer, "member");

    await expect(
      service.saveDraft(viewerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: doc("nope") }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      service.publish(viewerCtx, workspace.id, space.key, page.id, { title: "Doc", contentJson: doc("nope"), baseVersionId: null }),
    ).rejects.toThrow(ForbiddenError);
  });
});

describe("page comments", () => {
  it("page-level and anchored comments with replies; view-only can comment", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });
    await service.setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");

    const root = await service.addPageComment(ctx(viewer, "member"), workspace.id, space.key, page.id, {
      bodyText: "Is this right?",
      anchor: { from: 0, to: 12, quote: "Is this right" },
    });
    expect(root.anchor).toEqual({ from: 0, to: 12, quote: "Is this right" });
    expect(root.resolved).toBe(false);

    const reply = await service.addPageComment(ownerCtx, workspace.id, space.key, page.id, {
      parentCommentId: root.id,
      bodyText: "Yes it is",
    });
    expect(reply.parentCommentId).toBe(root.id);
    await expect(
      service.addPageComment(ownerCtx, workspace.id, space.key, page.id, { parentCommentId: reply.id, bodyText: "no" }),
    ).rejects.toThrow(ValidationError);

    const tree = await service.listPageComments(ownerCtx, workspace.id, space.key, page.id);
    expect(tree).toHaveLength(1);
    expect(tree[0]?.replies).toHaveLength(1);
    expect(tree[0]?.replies[0]?.author).toBe(owner.name);
  });

  it("rejects comment attachment ids that do not belong to the page", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    await expect(
      service.addPageComment(ownerCtx, workspace.id, space.key, page.id, { bodyText: "x", attachmentIds: [randomUUID()] }),
    ).rejects.toThrow(NotFoundError);

    // A real attachment, but one that belongs to another page.
    const other = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Other" });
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
    await expect(
      service.addPageComment(ownerCtx, workspace.id, space.key, page.id, { bodyText: "x", attachmentIds: [row.id] }),
    ).rejects.toThrow(NotFoundError);

    // On the page the file actually belongs to, the same id is accepted.
    const comment = await service.addPageComment(ownerCtx, workspace.id, space.key, other.id, { bodyText: "x", attachmentIds: [row.id] });
    expect(comment.id).toBeDefined();
  });

  it("notifies mentions, the parent author, and the page creator", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const memberCtx = ctx(member, "member");
    const mia = await createUser({ name: "Mia" });
    await createMembership({ workspaceId: workspace.id, userId: mia.id, role: "member" });
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    const root = await service.addPageComment(memberCtx, workspace.id, space.key, page.id, { bodyText: "@Mia please look" });
    const reply = await service.addPageComment(ownerCtx, workspace.id, space.key, page.id, { parentCommentId: root.id, bodyText: "ok" });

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
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Doc" });

    const comment = await service.addPageComment(memberCtx, workspace.id, space.key, page.id, { bodyText: "first" });
    await expect(
      service.updatePageComment(ownerCtx, workspace.id, space.key, page.id, comment.id, { bodyText: "nope", bodyJson: null }),
    ).rejects.toThrow(ForbiddenError);

    const edited = await service.updatePageComment(memberCtx, workspace.id, space.key, page.id, comment.id, {
      bodyText: "first, edited",
      bodyJson: null,
    });
    expect(edited.editedAt).not.toBeNull();

    await expect(service.deletePageComment(ownerCtx, workspace.id, space.key, page.id, comment.id)).resolves.toBeUndefined();
    expect(await service.listPageComments(ownerCtx, workspace.id, space.key, page.id)).toHaveLength(0);

    const second = await service.addPageComment(memberCtx, workspace.id, space.key, page.id, { bodyText: "second" });
    const reply = await service.addPageComment(ownerCtx, workspace.id, space.key, page.id, { parentCommentId: second.id, bodyText: "r" });
    await expect(service.resolvePageComment(ownerCtx, workspace.id, space.key, page.id, reply.id, true)).rejects.toThrow(ValidationError);
    await service.resolvePageComment(memberCtx, workspace.id, space.key, page.id, second.id, true);
    expect((await service.listPageComments(ownerCtx, workspace.id, space.key, page.id))[0]?.resolved).toBe(true);
    await service.resolvePageComment(ownerCtx, workspace.id, space.key, page.id, second.id, false);
    expect((await service.listPageComments(ownerCtx, workspace.id, space.key, page.id))[0]?.resolved).toBe(false);
  });
});

describe("templates", () => {
  it("lists the seeded built-ins first; only the owner creates workspace templates", async () => {
    const { owner, member, workspace, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");

    const listed = await service.listTemplates(ownerCtx, workspace.id);
    expect(listed.map((t) => t.name)).toEqual(["Decision record", "Meeting notes", "Spec", "Sprint retro"]);
    expect(listed.every((t) => t.isBuiltin)).toBe(true);

    await expect(
      service.createTemplate(ctx(member, "member"), workspace.id, { name: "Custom", description: null, contentJson: null }),
    ).rejects.toThrow(ForbiddenError);

    const created = await service.createTemplate(ownerCtx, workspace.id, {
      name: "Release notes",
      description: "Per release",
      contentJson: null,
    });
    expect(created.isBuiltin).toBe(false);

    const again = await service.listTemplates(ownerCtx, workspace.id);
    expect(again).toHaveLength(5);
    expect(again.map((t) => t.isBuiltin)).toEqual([true, true, true, true, false]);
    expect(again[4]?.name).toBe("Release notes");
  });
});

describe("issue refs and backlinks", () => {
  async function pageWithRefs(ownerCtx: Ctx, workspaceId: string, spaceKey: string) {
    const project = await createProject({ workspaceId, key: "ENG" });
    const issue = await createIssue({ projectId: project.id, number: 42, reporterId: ownerCtx.userId, title: "Fix login" });
    const page = await service.createPage(ownerCtx, workspaceId, spaceKey, { title: "Status" });
    await service.publish(ownerCtx, workspaceId, spaceKey, page.id, {
      title: "Status",
      message: null,
      baseVersionId: null,
      contentJson: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "issue", attrs: { projectKey: "eng", number: 42 } },
              { type: "text", text: "ENG-42", marks: [{ type: "link", attrs: { href: "/issues/ENG-42" } }] },
              { type: "issue", attrs: { projectKey: "OPS", number: 9 } },
            ],
          },
        ],
      },
    });
    return { issue, page };
  }

  it("recognises an issue link stored as a TipTap mark", () => {
    const refs = issueRefsFromJson({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "ENG-42", marks: [{ type: "link", attrs: { href: "/issues/ENG-42" } }] },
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
    const refs = issueRefsFromJson({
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
    const { issue, page } = await pageWithRefs(ownerCtx, workspace.id, space.key);

    const refs = await testDb.select({ issueId: pageIssueRefs.issueId }).from(pageIssueRefs).where(eq(pageIssueRefs.pageId, page.id));
    // Chip and link point at the same issue; OPS-9 does not exist in this workspace.
    expect(refs).toEqual([{ issueId: issue.id }]);
  });

  it("re-publishing without refs clears them", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const { page } = await pageWithRefs(ownerCtx, workspace.id, space.key);

    const [version] = await service.listVersions(ownerCtx, workspace.id, space.key, page.id);
    expect(version).toBeDefined();
    await service.publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Status",
      message: null,
      baseVersionId: version?.id ?? null,
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "plain" }] }] },
    });

    const refs = await testDb.select({ issueId: pageIssueRefs.issueId }).from(pageIssueRefs).where(eq(pageIssueRefs.pageId, page.id));
    expect(refs).toHaveLength(0);
  });

  it("backlinks are workspace-scoped, follow page access, and skip archived pages", async () => {
    const { owner, viewer, outsider, workspace, otherWorkspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const { issue, page } = await pageWithRefs(ownerCtx, workspace.id, space.key);

    expect(await service.issueBacklinks(ownerCtx, workspace.id, issue.id)).toEqual([{ pageId: page.id, spaceKey: "ENG", title: "Status" }]);
    // A plain member with view access can still see the backlink.
    await service.setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    expect(await service.issueBacklinks(ctx(viewer, "member"), workspace.id, issue.id)).toHaveLength(1);

    // Outside the workspace the issue is not found (existence not revealed).
    await expect(service.issueBacklinks(ctx(outsider, "owner", otherWorkspace.id), workspace.id, issue.id)).rejects.toThrow(NotFoundError);
    await expect(service.issueBacklinks(ownerCtx, workspace.id, randomUUID())).rejects.toThrow(NotFoundError);

    // Archived pages do not backlink.
    await service.archivePage(ownerCtx, workspace.id, space.key, page.id);
    expect(await service.issueBacklinks(ownerCtx, workspace.id, issue.id)).toHaveLength(0);
    await service.restorePage(ownerCtx, workspace.id, space.key, page.id);
    expect(await service.issueBacklinks(ownerCtx, workspace.id, issue.id)).toHaveLength(1);

    // Without space access the page is hidden even from a workspace member.
    await service.updateSpace(ownerCtx, workspace.id, space.key, { defaultAccess: "none" });
    await service.removeSpaceMember(ownerCtx, workspace.id, space.key, viewer.id);
    expect(await service.issueBacklinks(ctx(viewer, "member"), workspace.id, issue.id)).toHaveLength(0);
    expect(await service.issueBacklinks(ownerCtx, workspace.id, issue.id)).toHaveLength(1);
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

describe("page view reads", () => {
  it("getPage returns the current version, editor, ancestors, and canEdit", async () => {
    const { owner, member, viewer, workspace, space, ctx, outsiderCtx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const parent = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Parent" });
    const child = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Child", parentId: parent.id });
    const published = await service.publish(ownerCtx, workspace.id, space.key, child.id, {
      title: "Child",
      contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }] },
      message: null,
      baseVersionId: null,
    });
    expect(published.versionNumber).toBe(1);

    const view = await service.getPage(ownerCtx, workspace.id, space.key, child.id);
    expect(view.title).toBe("Child");
    expect(view.versionNumber).toBe(1);
    expect(view.contentText).toContain("Hello world");
    expect(view.editor?.name).toBe(owner.name);
    expect(view.canEdit).toBe(true);
    expect(view.ancestors).toEqual([{ id: parent.id, title: "Parent" }]);
    expect(view.hasDraft).toBe(false);

    // The space default is "edit"; a view-only member row must drop edit rights.
    await service.setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
    const viewerView = await service.getPage(ctx(viewer, "member"), workspace.id, space.key, child.id);
    expect(viewerView.canEdit).toBe(false);
    expect((await service.getPage(ctx(member, "member"), workspace.id, space.key, child.id)).canEdit).toBe(true);
    await expect(service.getPage(outsiderCtx, workspace.id, space.key, child.id)).rejects.toThrow(NotFoundError);
  });

  it("getPage surfaces referenced issues with live status", async () => {
    const { owner, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const project = await createProject({ workspaceId: workspace.id, key: "ENG", name: "Engineering" });
    const issue = await createIssue({ projectId: project.id, reporterId: owner.id, title: "Ship the wiki" });
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Ref page" });
    await service.publish(ownerCtx, workspace.id, space.key, page.id, {
      title: "Ref page",
      contentJson: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "issue", attrs: { projectKey: "ENG", number: issue.number } }] }],
      },
      message: null,
      baseVersionId: null,
    });

    const view = await service.getPage(ownerCtx, workspace.id, space.key, page.id);
    expect(view.issueRefs).toEqual([{ projectKey: "ENG", number: issue.number }]);
    expect(view.issues).toHaveLength(1);
    expect(view.issues[0]).toMatchObject({ key: `ENG-${issue.number}`, status: "todo" });

    await db.update(issues).set({ status: "done" }).where(eq(issues.id, issue.id));
    expect((await service.getPage(ownerCtx, workspace.id, space.key, page.id)).issues[0]?.status).toBe("done");
  });

  it("recentPages orders by update time, skips archived, and respects space access", async () => {
    const { owner, viewer, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const a = await service.createPage(ownerCtx, workspace.id, space.key, { title: "A" });
    const prod = await service.createSpace(ownerCtx, workspace.id, { key: "PROD", name: "Product" });
    await service.createPage(ownerCtx, workspace.id, prod.key, { title: "B" });
    await db.update(pages).set({ updatedAt: now() }).where(eq(pages.id, a.id));

    const recent = await service.recentPages(ownerCtx, workspace.id, 10);
    expect(recent.map((row) => row.title)).toEqual(["A", "B"]);
    expect(recent[0]?.spaceKey).toBe(space.key);
    expect(recent[0]?.editorName).toBeNull();

    const archivedPage = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Z" });
    await db.update(pages).set({ updatedAt: now() }).where(eq(pages.id, archivedPage.id));
    await service.archivePage(ownerCtx, workspace.id, space.key, archivedPage.id);
    expect((await service.recentPages(ownerCtx, workspace.id, 10)).map((row) => row.title)).not.toContain("Z");

    await service.updateSpace(ownerCtx, workspace.id, prod.key, { defaultAccess: "none" });
    expect((await service.recentPages(ownerCtx, workspace.id, 10)).map((row) => row.title)).toContain("B");
    expect((await service.recentPages(ctx(viewer, "member"), workspace.id, 10)).map((row) => row.title)).toEqual(["A"]);
  });

  it("listMyDrafts returns only the caller's drafts", async () => {
    const { owner, member, workspace, space, ctx } = await setup();
    const ownerCtx = ctx(owner, "owner");
    const page = await service.createPage(ownerCtx, workspace.id, space.key, { title: "Page" });
    await service.saveDraft(ctx(member, "member"), workspace.id, space.key, page.id, {
      title: "Draft title",
      contentJson: { type: "doc", content: [] },
      baseVersionId: null,
    });

    expect(await service.listMyDrafts(ownerCtx, workspace.id)).toHaveLength(0);
    const drafts = await service.listMyDrafts(ctx(member, "member"), workspace.id);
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
    const foreignSpace = await service.createSpace(outsiderCtx, otherWorkspace.id, { key: "FOO", name: "Foo" });

    await db.insert(stars).values({ userId: owner.id, targetType: "space", targetId: space.id });
    await db.insert(stars).values({ userId: owner.id, targetType: "space", targetId: foreignSpace.id });

    expect(await service.starredSpaceIds(ownerCtx, workspace.id)).toEqual([space.id]);
    await expect(service.starredSpaceIds(outsiderCtx, workspace.id)).rejects.toThrow(NotFoundError);
  });
});

describe("wiki content validation (golden rule 5)", () => {
  const scope = { workspaceId: "00000000-0000-4000-8000-000000000001", spaceKey: "ENG", pageId: "00000000-0000-4000-8000-000000000002" };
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
