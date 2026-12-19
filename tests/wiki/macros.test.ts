import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pages as pageTable } from "@/db/schema/wiki";
import { checkCommentJson } from "@/lib/comments/rich-text";
import type { EditorJson } from "@/lib/editor/validate-content";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { jsonToPlainText } from "@/lib/wiki/content-text";
import { listChildPages } from "@/lib/wiki/macros";
import { mergeWikiDocs } from "@/lib/wiki/merge";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { createPage } from "@/lib/wiki/pages";
import { renderWikiHtml } from "@/lib/wiki/render-html";
import { wikiContentJsonSchema } from "@/lib/wiki/schemas";
import { createSpace, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const doc = (...content: EditorJson[]): EditorJson => ({ type: "doc", content });
const heading = (level: number, text: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const toc = { type: "tocMacro" };
const childPages = { type: "childPagesMacro" };

describe("macros in content", () => {
  it("validate in wiki content and are rejected in comments", () => {
    expect(wikiContentJsonSchema.safeParse(doc(toc, childPages)).success).toBe(true);
    expect(checkCommentJson(doc(toc))).toMatch(/unsupported/);
    expect(checkCommentJson(doc(childPages))).toMatch(/unsupported/);
  });

  it("carry no attributes", () => {
    expect(wikiContentJsonSchema.safeParse(doc({ type: "tocMacro", attrs: { depth: 3 } })).success).toBe(false);
    expect(wikiContentJsonSchema.safeParse(doc({ type: "childPagesMacro", attrs: { title: "Leak" } })).success).toBe(false);
  });

  it("index no text and add no empty diff lines", () => {
    expect(
      jsonToPlainText(
        doc({ type: "paragraph", content: [{ type: "text", text: "A" }] }, toc, childPages, {
          type: "paragraph",
          content: [{ type: "text", text: "B" }],
        }),
      ),
    ).toBe("A\nB");
  });

  it("keep the macro when both sides edit around it", () => {
    const base = doc({ type: "paragraph", content: [{ type: "text", text: "Intro" }] }, toc, {
      type: "paragraph",
      content: [{ type: "text", text: "Outro" }],
    });
    const current = doc({ type: "paragraph", content: [{ type: "text", text: "Intro edited by them" }] }, toc, {
      type: "paragraph",
      content: [{ type: "text", text: "Outro" }],
    });
    const yours = doc({ type: "paragraph", content: [{ type: "text", text: "Intro" }] }, toc, {
      type: "paragraph",
      content: [{ type: "text", text: "Outro edited by me" }],
    });
    const merged = mergeWikiDocs(base, current, yours);
    expect(merged.conflictBlocks).toBe(0);
    expect((merged.doc.content ?? []).some((node) => node.type === "tocMacro")).toBe(true);
  });
});

describe("server-side rendering of the macros", () => {
  const content = doc(
    heading(1, "Top"),
    heading(2, "Alpha section"),
    heading(2, "Beta section"),
    heading(2, "Beta section"),
    toc,
    childPages,
  );

  it("builds the TOC from the rendered headings with the client's anchor ids", () => {
    const html = renderWikiHtml(content, { tocLabel: "On this page" });
    expect(html).toContain('<h1 id="top">');
    expect(html).toContain('<h2 id="alpha-section">');
    expect(html).toContain('<h2 id="beta-section">');
    expect(html).toContain('<h2 id="beta-section-2">');
    expect(html).toContain('href="#alpha-section"');
    expect(html).toContain(">Alpha section</a>");
    expect(html).toContain('href="#beta-section-2"');
    expect(html).toContain("On this page");
    expect(html).toContain('data-toc-macro=""');
  });

  it("fills child pages with the provided list and nothing else", () => {
    const html = renderWikiHtml(content, {
      childPagesLabel: "Child pages",
      childPages: [
        { id: "5f0c6f0e-8a4a-4d3e-9c1b-2f7a9d8e4b10", title: "Child A", href: "/w/acme/wiki/ENG/5f0c6f0e-8a4a-4d3e-9c1b-2f7a9d8e4b10" },
      ],
    });
    expect(html).toContain('data-child-pages-macro=""');
    expect(html).toContain('href="/w/acme/wiki/ENG/5f0c6f0e-8a4a-4d3e-9c1b-2f7a9d8e4b10"');
    expect(html).toContain(">Child A</a>");
    expect(html).toContain("Child pages");
  });

  it("drops a macro's injected hrefs that leave the site", () => {
    const html = renderWikiHtml(content, {
      childPages: [{ id: "5f0c6f0e-8a4a-4d3e-9c1b-2f7a9d8e4b10", title: "Evil", href: "javascript:alert(1)" }],
    });
    expect(html).not.toContain("javascript:");
    expect(html).toContain("Evil");
  });
});

function ctxFor(userId: string, workspaceId: string, role: "owner" | "member"): Ctx {
  return {
    userId,
    memberships: new Map([[workspaceId, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
}

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const viewer = await createUser({ name: "Viewer" });
  const granted = await createUser({ name: "Granted" });
  const stranger = await createUser({ name: "Stranger" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const otherWorkspace = await createWorkspace({ ownerId: stranger.id });
  for (const user of [member, viewer, granted]) {
    await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  }
  const ownerCtx = ctxFor(owner.id, workspace.id, "owner");
  const memberCtx = ctxFor(member.id, workspace.id, "member");
  const viewerCtx = ctxFor(viewer.id, workspace.id, "member");
  const grantedCtx = ctxFor(granted.id, workspace.id, "member");
  const strangerCtx = ctxFor(stranger.id, otherWorkspace.id, "owner");
  const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
  await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
  return { workspace, otherWorkspace, space, ownerCtx, memberCtx, viewerCtx, grantedCtx, strangerCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("listChildPages", () => {
  it("lists direct children by rank for owner, member and viewer; not for an outsider or another workspace", async () => {
    const s = await setup();
    const parent = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Parent", parentId: null });
    const second = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Second", parentId: parent.id });
    const first = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "First", parentId: parent.id });
    const grandchild = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Grandchild", parentId: first.id });
    await db.update(pageTable).set({ rank: "a1" }).where(eq(pageTable.id, first.id));
    await db.update(pageTable).set({ rank: "a2" }).where(eq(pageTable.id, second.id));

    for (const ctx of [s.ownerCtx, s.memberCtx, s.viewerCtx]) {
      const children = await listChildPages(ctx, s.workspace.id, s.space.key, parent.id);
      expect(children.map((child) => child.id)).toEqual([first.id, second.id]);
      expect(children.map((child) => child.id)).not.toContain(grandchild.id);
    }

    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    // With the space locked, a plain member cannot even open the parent; the owner still can.
    await expect(listChildPages(s.memberCtx, s.workspace.id, s.space.key, parent.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listChildPages(s.ownerCtx, s.workspace.id, s.space.key, parent.id)).resolves.toHaveLength(2);
    await expect(listChildPages(s.strangerCtx, s.workspace.id, s.space.key, parent.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("hides restricted, archived and deleted children from readers without a grant", async () => {
    const s = await setup();
    const parent = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Parent", parentId: null });
    const open = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Open", parentId: parent.id });
    const secret = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Secret", parentId: parent.id });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived", parentId: parent.id });
    const deleted = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Deleted", parentId: parent.id });
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, secret.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    await db.update(pageTable).set({ archivedAt: new Date() }).where(eq(pageTable.id, archived.id));
    await db.update(pageTable).set({ deletedAt: new Date() }).where(eq(pageTable.id, deleted.id));

    const memberChildren = await listChildPages(s.memberCtx, s.workspace.id, s.space.key, parent.id);
    expect(memberChildren.map((child) => child.id)).toEqual([open.id]);
    const grantedChildren = await listChildPages(s.grantedCtx, s.workspace.id, s.space.key, parent.id);
    expect(grantedChildren.map((child) => child.id).sort()).toEqual([open.id, secret.id].sort());
    // The owner sees the restricted page too, but never the archived or deleted ones.
    const ownerChildren = await listChildPages(s.ownerCtx, s.workspace.id, s.space.key, parent.id);
    expect(ownerChildren.map((child) => child.id).sort()).toEqual([open.id, secret.id].sort());
  });

  it("rejects a parent from another space", async () => {
    const s = await setup();
    const otherSpace = await createSpace(s.ownerCtx, s.workspace.id, { key: "OPS", name: "Operations" });
    const foreign = await createPage(s.ownerCtx, s.workspace.id, otherSpace.key, { title: "Foreign", parentId: null });
    await expect(listChildPages(s.ownerCtx, s.workspace.id, s.space.key, foreign.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
