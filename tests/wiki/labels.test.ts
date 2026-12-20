import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pageLabels, pages as pageTable } from "@/db/schema/wiki";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { MAX_LABEL_LENGTH, MAX_PAGE_LABELS } from "@/lib/wiki/label-format";
import {
  addPageLabel,
  deletePageLabel,
  listPageLabels,
  listPagesByLabel,
  listSpaceLabels,
  removePageLabel,
  renamePageLabel,
} from "@/lib/wiki/labels";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { createPage } from "@/lib/wiki/pages";
import * as schemas from "@/lib/wiki/schemas";
import { createSpace, setSpaceMember, updateSpace } from "@/lib/wiki/spaces";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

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

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const viewer = await createUser({ name: "Viewer" });
  const granted = await createUser({ name: "Granted" });
  const stranger = await createUser({ name: "Stranger" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  const otherWorkspace = await createWorkspace({ ownerId: stranger.id });
  for (const user of [member, viewer, granted]) await createMembership({ workspaceId: workspace.id, userId: user.id, role: "member" });
  const ownerCtx = ctxFor(owner.id, workspace.id, "owner");
  const memberCtx = ctxFor(member.id, workspace.id, "member");
  const viewerCtx = ctxFor(viewer.id, workspace.id, "member");
  const grantedCtx = ctxFor(granted.id, workspace.id, "member");
  const strangerCtx = ctxFor(stranger.id, otherWorkspace.id, "owner");
  const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
  await setSpaceMember(ownerCtx, workspace.id, space.key, viewer.id, "view");
  const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Runbook", parentId: null });
  return { workspace, otherWorkspace, space, page, ownerCtx, memberCtx, viewerCtx, grantedCtx, strangerCtx };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("label schema", () => {
  const parse = (value: string) => schemas.pageLabelSchema.safeParse(value);

  it("trims, collapses whitespace and lowercases", () => {
    expect(parse("  Release   Notes ")).toMatchObject({ success: true, data: "release notes" });
  });

  it("rejects empty, too long and control-character labels", () => {
    expect(parse("   ").success).toBe(false);
    expect(parse("a".repeat(MAX_LABEL_LENGTH)).success).toBe(true);
    expect(parse("a".repeat(MAX_LABEL_LENGTH + 1)).success).toBe(false);
    expect(parse("bad\u0000label").success).toBe(false);
    expect(parse("bidi\u202elabel").success).toBe(false);
  });

  it("counts the length after normalization, so padding cannot push a label over the limit", () => {
    expect(parse(`  ${"a".repeat(MAX_LABEL_LENGTH)}  `).success).toBe(true);
  });

  it("scopes add and remove to a page and a workspace", () => {
    const ids = { workspaceId: crypto.randomUUID(), spaceKey: "ENG", pageId: crypto.randomUUID() };
    expect(schemas.addPageLabelSchema.safeParse({ ...ids, label: "Docs" })).toMatchObject({ success: true, data: { label: "docs" } });
    expect(schemas.addPageLabelSchema.safeParse({ ...ids, label: "" }).success).toBe(false);
    expect(schemas.removePageLabelSchema.safeParse({ ...ids, workspaceId: "not-a-uuid", label: "docs" }).success).toBe(false);
  });
});

describe("page_labels constraints", () => {
  it("treats labels as case-insensitive and unique per page", async () => {
    const s = await setup();
    await db.insert(pageLabels).values({ pageId: s.page.id, label: "docs" });
    await expect(db.execute(sql`insert into page_labels (page_id, label) values (${s.page.id}, 'DOCS')`)).rejects.toThrow();
  });

  it("deletes labels with their page", async () => {
    const s = await setup();
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "docs");
    await db.delete(pageTable).where(eq(pageTable.id, s.page.id));
    expect(await db.select().from(pageLabels)).toHaveLength(0);
  });
});

describe("page labels", () => {
  it("adds, lists alphabetically and removes; adding twice changes nothing", async () => {
    const s = await setup();
    const args = [s.workspace.id, s.space.key, s.page.id] as const;
    await addPageLabel(s.ownerCtx, ...args, "zeta");
    await addPageLabel(s.ownerCtx, ...args, "alpha");
    const again = await addPageLabel(s.ownerCtx, ...args, "alpha");
    expect(again).toEqual(["alpha", "zeta"]);
    expect(await listPageLabels(s.viewerCtx, ...args)).toEqual(["alpha", "zeta"]);
    expect(await removePageLabel(s.ownerCtx, ...args, "zeta")).toEqual(["alpha"]);
    // Removing something that is not there is fine.
    expect(await removePageLabel(s.ownerCtx, ...args, "zeta")).toEqual(["alpha"]);
  });

  it("stops at the per-page limit but still accepts a label the page already has", async () => {
    const s = await setup();
    const args = [s.workspace.id, s.space.key, s.page.id] as const;
    for (let i = 0; i < MAX_PAGE_LABELS; i += 1) await addPageLabel(s.ownerCtx, ...args, `label-${String(i).padStart(2, "0")}`);
    await expect(addPageLabel(s.ownerCtx, ...args, "one-too-many")).rejects.toBeInstanceOf(ValidationError);
    await expect(addPageLabel(s.ownerCtx, ...args, "label-00")).resolves.toHaveLength(MAX_PAGE_LABELS);
    await removePageLabel(s.ownerCtx, ...args, "label-00");
    await expect(addPageLabel(s.ownerCtx, ...args, "one-too-many")).resolves.toContain("one-too-many");
  });

  it("never exceeds the limit when adds race", async () => {
    const s = await setup();
    const args = [s.workspace.id, s.space.key, s.page.id] as const;
    const attempts = Array.from({ length: MAX_PAGE_LABELS + 8 }, (_, i) =>
      addPageLabel(s.ownerCtx, ...args, `race-${i}`).then(
        () => "ok",
        () => "refused",
      ),
    );
    const results = await Promise.all(attempts);
    expect(results.filter((r) => r === "ok")).toHaveLength(MAX_PAGE_LABELS);
    expect(await listPageLabels(s.ownerCtx, ...args)).toHaveLength(MAX_PAGE_LABELS);
  });
});

describe("page labels authorization", () => {
  it("lets owner and member edit, lets a viewer read but not write", async () => {
    const s = await setup();
    const args = [s.workspace.id, s.space.key, s.page.id] as const;
    await expect(addPageLabel(s.ownerCtx, ...args, "owner-label")).resolves.toContain("owner-label");
    await expect(addPageLabel(s.memberCtx, ...args, "member-label")).resolves.toContain("member-label");
    await expect(listPageLabels(s.viewerCtx, ...args)).resolves.toHaveLength(2);
    await expect(addPageLabel(s.viewerCtx, ...args, "nope")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(removePageLabel(s.viewerCtx, ...args, "owner-label")).rejects.toBeInstanceOf(ForbiddenError);
    expect(await listPageLabels(s.ownerCtx, ...args)).not.toContain("nope");
  });

  it("answers not found to another workspace, and writes nothing", async () => {
    const s = await setup();
    await expect(addPageLabel(s.strangerCtx, s.workspace.id, s.space.key, s.page.id, "x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(listPageLabels(s.strangerCtx, s.workspace.id, s.space.key, s.page.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listSpaceLabels(s.strangerCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(NotFoundError);
    // Their own workspace id with our space key finds no space either.
    await expect(addPageLabel(s.strangerCtx, s.otherWorkspace.id, s.space.key, s.page.id, "x")).rejects.toBeInstanceOf(NotFoundError);
    expect(await db.select().from(pageLabels)).toHaveLength(0);
  });

  it("hides every label of a restricted page from members without a grant", async () => {
    const s = await setup();
    const args = [s.workspace.id, s.space.key, s.page.id] as const;
    await addPageLabel(s.ownerCtx, ...args, "secret-topic");
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, {
      inheritSpaceAccess: false,
      grants: [{ userId: s.grantedCtx.userId, access: "edit" }],
    });

    await expect(listPageLabels(s.memberCtx, ...args)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(addPageLabel(s.memberCtx, ...args, "x")).rejects.toBeInstanceOf(ForbiddenError);
    expect(await listSpaceLabels(s.memberCtx, s.workspace.id, s.space.key)).toEqual([]);
    expect(await listPagesByLabel(s.memberCtx, s.workspace.id, s.space.key, "secret-topic")).toEqual([]);

    expect(await listSpaceLabels(s.grantedCtx, s.workspace.id, s.space.key)).toEqual([{ label: "secret-topic", count: 1 }]);
    expect(await listPagesByLabel(s.grantedCtx, s.workspace.id, s.space.key, "secret-topic")).toMatchObject([
      { id: s.page.id, title: "Runbook" },
    ]);
    expect(await listSpaceLabels(s.ownerCtx, s.workspace.id, s.space.key)).toHaveLength(1);
  });

  it("refuses a space the caller cannot read", async () => {
    const s = await setup();
    await updateSpace(s.ownerCtx, s.workspace.id, s.space.key, { defaultAccess: "none" });
    await expect(listSpaceLabels(s.memberCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(listPagesByLabel(s.memberCtx, s.workspace.id, s.space.key, "x")).rejects.toBeInstanceOf(ForbiddenError);
    // An explicit view grant on the space is enough.
    await expect(listSpaceLabels(s.viewerCtx, s.workspace.id, s.space.key)).resolves.toEqual([]);
  });
});

describe("space label browse", () => {
  it("counts live, non-archived, readable pages and sorts by count then name", async () => {
    const s = await setup();
    const second = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Second", parentId: null });
    const archived = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Archived", parentId: null });
    const deleted = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Deleted", parentId: null });
    for (const page of [s.page, second, archived, deleted]) await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, page.id, "ops");
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "alpha");
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, second.id, "beta");
    await db.update(pageTable).set({ archivedAt: new Date() }).where(eq(pageTable.id, archived.id));
    await db.update(pageTable).set({ deletedAt: new Date() }).where(eq(pageTable.id, deleted.id));

    expect(await listSpaceLabels(s.viewerCtx, s.workspace.id, s.space.key)).toEqual([
      { label: "ops", count: 2 },
      { label: "alpha", count: 1 },
      { label: "beta", count: 1 },
    ]);
    const pages = await listPagesByLabel(s.viewerCtx, s.workspace.id, s.space.key, "ops");
    expect(pages.map((p) => p.title).sort()).toEqual(["Runbook", "Second"]);
  });

  it("does not mix in pages from another space", async () => {
    const s = await setup();
    const other = await createSpace(s.ownerCtx, s.workspace.id, { key: "OPS", name: "Operations" });
    const elsewhere = await createPage(s.ownerCtx, s.workspace.id, other.key, { title: "Elsewhere", parentId: null });
    await addPageLabel(s.ownerCtx, s.workspace.id, other.key, elsewhere.id, "shared");
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "shared");
    expect(await listSpaceLabels(s.ownerCtx, s.workspace.id, s.space.key)).toEqual([{ label: "shared", count: 1 }]);
    expect((await listPagesByLabel(s.ownerCtx, s.workspace.id, s.space.key, "shared")).map((p) => p.title)).toEqual(["Runbook"]);
  });
});

describe("label management", () => {
  it("renames a label on every page of the space, keeping pages that already had the new one", async () => {
    const s = await setup();
    const second = await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Second", parentId: null });
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "typo");
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, second.id, "typo");
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, second.id, "fixed");

    await renamePageLabel(s.ownerCtx, s.workspace.id, s.space.key, "typo", "fixed");
    expect(await listPageLabels(s.ownerCtx, s.workspace.id, s.space.key, s.page.id)).toEqual(["fixed"]);
    expect(await listPageLabels(s.ownerCtx, s.workspace.id, s.space.key, second.id)).toEqual(["fixed"]);
  });

  it("deletes a label from the space only", async () => {
    const s = await setup();
    const otherSpace = await createSpace(s.ownerCtx, s.workspace.id, { key: "OPS", name: "Operations" });
    const otherPage = await createPage(s.ownerCtx, s.workspace.id, otherSpace.key, { title: "Ops", parentId: null });
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "obsolete");
    await addPageLabel(s.ownerCtx, s.workspace.id, otherSpace.key, otherPage.id, "obsolete");

    await deletePageLabel(s.ownerCtx, s.workspace.id, s.space.key, "obsolete");
    expect(await listPageLabels(s.ownerCtx, s.workspace.id, s.space.key, s.page.id)).toEqual([]);
    expect(await listPageLabels(s.ownerCtx, s.workspace.id, otherSpace.key, otherPage.id)).toEqual(["obsolete"]);
  });

  it("needs space admin access and a workspace membership", async () => {
    const s = await setup();
    await addPageLabel(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "typo");
    await expect(renamePageLabel(s.memberCtx, s.workspace.id, s.space.key, "typo", "fixed")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deletePageLabel(s.viewerCtx, s.workspace.id, s.space.key, "typo")).rejects.toBeInstanceOf(ForbiddenError);
    await expect(renamePageLabel(s.strangerCtx, s.workspace.id, s.space.key, "typo", "fixed")).rejects.toBeInstanceOf(NotFoundError);
    // The owner (always a space admin) can.
    await expect(renamePageLabel(s.ownerCtx, s.workspace.id, s.space.key, "typo", "fixed")).resolves.toBeUndefined();
  });
});
