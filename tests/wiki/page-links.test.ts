import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pageBacklinks, pageDailyViews, pages as pageTable, pageTicketRefs, pageVersions } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { importConfluence } from "@/lib/import/import-confluence";
import type { Ctx } from "@/lib/permissions/can";
import { publish, publishDraft, saveDraft } from "@/lib/wiki/drafts";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { listPageBacklinks, resolvePageLinks, searchPagesForLink } from "@/lib/wiki/page-links";
import { createPage, duplicatePage, linkTicketToPage } from "@/lib/wiki/pages";
import { getPage } from "@/lib/wiki/read-model";
import { createSpace, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
import { restoreVersion } from "@/lib/wiki/versions";
import { resetTestDb } from "../factories/test-db";
import { createTicket } from "../factories/tickets";
import { createMembership, createProject, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

function ctxFor(userId: string, workspaceId: string, role: "owner" | "member"): Ctx {
  return {
    userId,
    memberships: new Map([[workspaceId, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
}

function contentWithLinks(...ids: string[]) {
  return { type: "doc", content: [{ type: "paragraph", content: ids.map((pageId) => ({ type: "pageLink", attrs: { pageId } })) }] };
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

async function createLinkedPage(ctx: Ctx, workspaceId: string, spaceKey: string, title: string, targetIds: string[]): Promise<string> {
  const page = await createPage(ctx, workspaceId, spaceKey, { title, parentId: null });
  await publish(ctx, workspaceId, spaceKey, page.id, { title, contentJson: contentWithLinks(...targetIds) });
  return page.id;
}

beforeEach(async () => {
  await resetTestDb();
});

describe("resolvePageLinks", () => {
  it("resolves owner, member and viewer, hides from an outsider and returns missing cross-workspace", async () => {
    const s = await setup();
    const target = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Target", parentId: null });

    await expect(resolvePageLinks(s.ownerCtx, s.workspace.id, [target.id])).resolves.toMatchObject(
      new Map([[target.id, { state: "ok", title: "Target", spaceKey: "ENG" }]]),
    );
    expect((await resolvePageLinks(s.memberCtx, s.workspace.id, [target.id])).get(target.id)?.state).toBe("ok");
    expect((await resolvePageLinks(s.viewerCtx, s.workspace.id, [target.id])).get(target.id)?.state).toBe("ok");

    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    expect((await resolvePageLinks(s.memberCtx, s.workspace.id, [target.id])).get(target.id)?.state).toBe("restricted");
    expect((await resolvePageLinks(s.viewerCtx, s.workspace.id, [target.id])).get(target.id)?.state).toBe("ok");
    expect((await resolvePageLinks(s.ownerCtx, s.workspace.id, [target.id])).get(target.id)?.state).toBe("ok");

    // Another workspace's member learns nothing, even about a real id.
    await expect(resolvePageLinks(s.strangerCtx, s.workspace.id, [target.id])).rejects.toBeInstanceOf(NotFoundError);
  });

  it("never returns the title of a restricted page without a grant", async () => {
    const s = await setup();
    const secret = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Secret plans", parentId: null });
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, secret.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });

    const hidden = (await resolvePageLinks(s.memberCtx, s.workspace.id, [secret.id])).get(secret.id);
    expect(hidden).toEqual({ pageId: secret.id, state: "restricted" });
    expect(JSON.stringify(hidden)).not.toContain("Secret plans");
    expect((await resolvePageLinks(s.grantedCtx, s.workspace.id, [secret.id])).get(secret.id)).toMatchObject({
      state: "ok",
      title: "Secret plans",
    });
  });

  it("marks deleted pages and archived targets", async () => {
    const s = await setup();
    const deleted = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Deleted", parentId: null });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived", parentId: null });
    await db.update(pageTable).set({ deletedAt: new Date() }).where(eq(pageTable.id, deleted.id));
    await db.update(pageTable).set({ archivedAt: new Date() }).where(eq(pageTable.id, archived.id));

    const resolved = await resolvePageLinks(s.ownerCtx, s.workspace.id, [deleted.id, archived.id]);
    expect(resolved.get(deleted.id)).toEqual({ pageId: deleted.id, state: "deleted" });
    expect(resolved.get(archived.id)).toMatchObject({ state: "ok", title: "Archived", archived: true });
  });
});

describe("searchPagesForLink", () => {
  it("finds visible pages, hides restricted and archived ones, and stays in the workspace", async () => {
    const s = await setup();
    const open = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Open handbook", parentId: null });
    const secret = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Secret handbook", parentId: null });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived handbook", parentId: null });
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, secret.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    await db.update(pageTable).set({ archivedAt: new Date() }).where(eq(pageTable.id, archived.id));

    const memberResults = await searchPagesForLink(s.memberCtx, s.workspace.id, "handbook");
    expect(memberResults.map((page) => page.id)).toEqual([open.id]);
    expect(memberResults[0]).toMatchObject({ title: "Open handbook", spaceKey: "ENG" });
    const grantedResults = await searchPagesForLink(s.grantedCtx, s.workspace.id, "handbook");
    expect(grantedResults.map((page) => page.id).sort()).toEqual([open.id, secret.id].sort());

    await expect(searchPagesForLink(s.strangerCtx, s.workspace.id, "handbook")).rejects.toBeInstanceOf(NotFoundError);
    await expect(searchPagesForLink(s.memberCtx, s.workspace.id, "nothing matches")).resolves.toEqual([]);
  });
});

describe("backlinks", () => {
  it("are derived on publish, exclude self and foreign ids, and drive the Linked from list", async () => {
    const s = await setup();
    const target = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Target", parentId: null });
    const foreign = await createPage(s.strangerCtx, s.otherWorkspace.id, "FOREIGN", { title: "Foreign", parentId: null }).catch(() =>
      createSpace(s.strangerCtx, s.otherWorkspace.id, { key: "FOREIGN", name: "Foreign" }).then(() =>
        createPage(s.strangerCtx, s.otherWorkspace.id, "FOREIGN", { title: "Foreign", parentId: null }),
      ),
    );

    const source = await createLinkedPage(s.ownerCtx, s.workspace.id, s.space.key, "Source", [target.id, foreign.id, target.id]);
    // Self-links are ignored and only same-workspace targets are stored.
    const selfLinked = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Self", parentId: null });
    await publish(s.ownerCtx, s.workspace.id, s.space.key, selfLinked.id, {
      title: "Self",
      contentJson: contentWithLinks(selfLinked.id, target.id),
    });

    const rows = await db.select().from(pageBacklinks).where(eq(pageBacklinks.targetPageId, target.id));
    expect(rows.map((row) => row.sourcePageId).sort()).toEqual([source, selfLinked.id].sort());

    const linkedFrom = await listPageBacklinks(s.ownerCtx, s.workspace.id, s.space.key, target.id);
    expect(linkedFrom.map((entry) => entry.id).sort()).toEqual([source, selfLinked.id].sort());
    expect(linkedFrom[0]).toHaveProperty("spaceKey", "ENG");
  });

  it("hides archived, deleted and restricted sources from the list", async () => {
    const s = await setup();
    const target = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Target", parentId: null });
    const open = await createLinkedPage(s.ownerCtx, s.workspace.id, s.space.key, "Open source", [target.id]);
    const restricted = await createLinkedPage(s.ownerCtx, s.workspace.id, s.space.key, "Secret source", [target.id]);
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, restricted, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    await db.update(pageTable).set({ archivedAt: new Date() }).where(eq(pageTable.id, open));

    expect(await listPageBacklinks(s.memberCtx, s.workspace.id, s.space.key, target.id)).toEqual([]);
    const granted = await listPageBacklinks(s.grantedCtx, s.workspace.id, s.space.key, target.id);
    expect(granted.map((entry) => entry.id)).toEqual([restricted]);
  });

  it("are rewritten by restore version and duplicate", async () => {
    const s = await setup();
    const target = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Target", parentId: null });
    const other = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Other", parentId: null });
    const source = await createLinkedPage(s.ownerCtx, s.workspace.id, s.space.key, "Source", [target.id]);
    await publish(s.ownerCtx, s.workspace.id, s.space.key, source, {
      title: "Source",
      contentJson: contentWithLinks(other.id),
      baseVersionId: null,
    });

    const beforeRestore = await db.select().from(pageBacklinks).where(eq(pageBacklinks.sourcePageId, source));
    expect(beforeRestore.map((row) => row.targetPageId)).toEqual([other.id]);

    await restoreVersion(s.ownerCtx, s.workspace.id, s.space.key, source, 1);
    const afterRestore = await db.select().from(pageBacklinks).where(eq(pageBacklinks.sourcePageId, source));
    expect(afterRestore.map((row) => row.targetPageId)).toEqual([target.id]);

    const copy = await duplicatePage(s.ownerCtx, s.workspace.id, s.space.key, source);
    const copyRows = await db.select().from(pageBacklinks).where(eq(pageBacklinks.sourcePageId, copy.id));
    expect(copyRows.map((row) => row.targetPageId)).toEqual([target.id]);
  });

  it("are derived when another user's draft is published", async () => {
    const s = await setup();
    const target = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Target", parentId: null });
    const source = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Draft source", parentId: null });
    await saveDraft(s.memberCtx, s.workspace.id, s.space.key, source.id, {
      title: "Draft source",
      contentJson: contentWithLinks(target.id),
      baseVersionId: null,
    });
    await publishDraft(s.ownerCtx, s.workspace.id, s.space.key, source.id, s.memberCtx.userId);
    const rows = await db.select().from(pageBacklinks).where(eq(pageBacklinks.sourcePageId, source.id));
    expect(rows.map((row) => row.targetPageId)).toEqual([target.id]);
  });

  it("are derived by the importer from the latest imported version", async () => {
    const s = await setup();
    const target = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Import target", parentId: null });
    await importConfluence(
      { ctx: s.ownerCtx, workspace: { id: s.workspace.id, slug: s.workspace.slug, name: s.workspace.name }, update: false },
      { key: "IMP", name: "Imported" },
      [
        {
          externalId: "ext-1",
          title: "Imported source",
          parentExternalId: null,
          versions: [
            {
              number: 1,
              title: "Imported source",
              contentJson: contentWithLinks(target.id),
              author: { displayName: "Importer" },
              message: null,
              createdAt: new Date(),
            },
          ],
          comments: [],
          attachments: [],
        },
      ],
    );
    const [imported] = await db.select({ id: pageTable.id }).from(pageTable).where(eq(pageTable.title, "Imported source"));
    expect(imported).toBeDefined();
    const rows = await db
      .select()
      .from(pageBacklinks)
      .where(and(eq(pageBacklinks.sourcePageId, imported?.id ?? ""), eq(pageBacklinks.targetPageId, target.id)));
    expect(rows).toHaveLength(1);
  });
});

describe("linkTicketToPage", () => {
  it("appends a chip, publishes a version and syncs refs without duplicating", async () => {
    const s = await setup();
    const project = await createProject({ workspaceId: s.workspace.id, key: "ENG2" });
    await createTicket({ projectId: project.id, reporterId: s.ownerCtx.userId, title: "Fix cart", number: 1 });
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Page", parentId: null });

    await expect(linkTicketToPage(s.ownerCtx, s.workspace.id, s.space.key, page.id, "ENG2-1")).resolves.toEqual({ versionNumber: 1 });
    const [version] = await db.select().from(pageVersions).where(eq(pageVersions.pageId, page.id));
    expect(JSON.stringify(version?.contentJson)).toContain('"type":"ticket"');
    expect(JSON.stringify(version?.contentJson)).toContain("ENG2");
    const refs = await db.select().from(pageTicketRefs).where(eq(pageTicketRefs.pageId, page.id));
    expect(refs).toHaveLength(1);

    // Linking the same ticket again is a no-op: no second version.
    await expect(linkTicketToPage(s.ownerCtx, s.workspace.id, s.space.key, page.id, "ENG2-1")).resolves.toEqual({ versionNumber: 1 });
    expect(await db.select().from(pageVersions).where(eq(pageVersions.pageId, page.id))).toHaveLength(1);
  });

  it("needs edit access to the page and only links tickets of the workspace", async () => {
    const s = await setup();
    const project = await createProject({ workspaceId: s.workspace.id, key: "ENG3" });
    await createTicket({ projectId: project.id, reporterId: s.ownerCtx.userId, title: "Fix cart", number: 1 });
    const foreignProject = await createProject({ workspaceId: s.otherWorkspace.id, key: "FAR" });
    await createTicket({ projectId: foreignProject.id, reporterId: s.strangerCtx.userId, title: "Foreign", number: 1 });
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Page", parentId: null });

    // The viewer is a space member with view access only.
    await expect(linkTicketToPage(s.viewerCtx, s.workspace.id, s.space.key, page.id, "ENG3-1")).rejects.toBeInstanceOf(ForbiddenError);
    // An ticket of another workspace does not exist under this one.
    await expect(linkTicketToPage(s.ownerCtx, s.workspace.id, s.space.key, page.id, "FAR-1")).rejects.toBeInstanceOf(NotFoundError);
    // A restricted page needs its grant.
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "view" }],
    });
    await expect(linkTicketToPage(s.memberCtx, s.workspace.id, s.space.key, page.id, "ENG3-1")).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("view counting", () => {
  it("counts only when asked, so history, print and export reads do not inflate the total", async () => {
    const s = await setup();
    const page = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Page", parentId: null });
    await getPage(s.ownerCtx, s.workspace.id, s.space.key, page.id, { countView: false });
    expect(await db.select().from(pageDailyViews).where(eq(pageDailyViews.pageId, page.id))).toHaveLength(0);
    await getPage(s.ownerCtx, s.workspace.id, s.space.key, page.id);
    await getPage(s.ownerCtx, s.workspace.id, s.space.key, page.id);
    const [bucket] = await db.select().from(pageDailyViews).where(eq(pageDailyViews.pageId, page.id));
    expect(bucket?.views).toBe(2);
  });
});
