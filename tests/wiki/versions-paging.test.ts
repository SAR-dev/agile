import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pageVersions } from "@/db/schema/wiki";
import type { Ctx } from "@/lib/permissions/can";
import { createPage } from "@/lib/wiki/pages";
import { createSpace } from "@/lib/wiki/spaces";
import { listVersions, VERSIONS_PAGE_SIZE } from "@/lib/wiki/versions";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

function ctxFor(userId: string, workspaceId: string): Ctx {
  return {
    userId,
    memberships: new Map([[workspaceId, "owner" as const]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("listVersions paging", () => {
  it("returns 50 newest versions per page with the real total, and clamps out-of-range pages", async () => {
    const owner = await createUser({ name: "Owner" });
    const workspace = await createWorkspace({ ownerId: owner.id });
    const ctx = ctxFor(owner.id, workspace.id);
    const space = await createSpace(ctx, workspace.id, { key: "ENG", name: "Engineering" });
    const page = await createPage(ctx, workspace.id, space.key, { title: "Page", parentId: null });
    const total = VERSIONS_PAGE_SIZE + 3;
    await db.insert(pageVersions).values(
      Array.from({ length: total }, (_, index) => ({
        pageId: page.id,
        versionNumber: index + 1,
        title: `v${index + 1}`,
        contentJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `v${index + 1}` }] }] },
        authorId: owner.id,
      })),
    );

    const first = await listVersions(ctx, workspace.id, space.key, page.id);
    expect(first.total).toBe(total);
    expect(first.pageCount).toBe(2);
    expect(first.page).toBe(1);
    expect(first.versions).toHaveLength(VERSIONS_PAGE_SIZE);
    expect(first.versions[0]?.versionNumber).toBe(total);

    const second = await listVersions(ctx, workspace.id, space.key, page.id, { page: 2 });
    expect(second.versions).toHaveLength(3);
    expect(second.versions[0]?.versionNumber).toBe(3);

    const clamped = await listVersions(ctx, workspace.id, space.key, page.id, { page: 99 });
    expect(clamped.page).toBe(2);
  });
});
