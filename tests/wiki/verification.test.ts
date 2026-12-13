import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { pages } from "@/db/schema/wiki";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { createPage } from "@/lib/wiki/pages";
import { getPage } from "@/lib/wiki/read-model";
import { createSpace } from "@/lib/wiki/spaces";
import { clearPageVerification, listReviewQueue, setPageOwner, verifyPage } from "@/lib/wiki/verification";
import { verificationStateFor } from "@/lib/wiki/verification-state";
import { resetTestDb } from "../factories/test-db";
import { createMembership, createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

async function setup() {
  const owner = await createUser({ name: "Owner" });
  const member = await createUser({ name: "Member" });
  const outsider = await createUser({ name: "Outsider" });
  const workspace = await createWorkspace({ ownerId: owner.id });
  await createMembership({ workspaceId: workspace.id, userId: member.id, role: "member" });
  const ctxFor = (userId: string, role: "owner" | "member"): Ctx => ({
    userId,
    memberships: new Map([[workspace.id, role]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
    systemRole: "user",
  });
  const ownerCtx = ctxFor(owner.id, "owner");
  const space = await createSpace(ownerCtx, workspace.id, { key: "ENG", name: "Engineering" });
  const page = await createPage(ownerCtx, workspace.id, space.key, { title: "Handbook", parentId: null });
  return { owner, member, outsider, workspace, space, page, ownerCtx, memberCtx: ctxFor(member.id, "member"), ctxFor };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("verification state (pure)", () => {
  const today = new Date("2026-12-12T12:00:00Z");
  it("derives verified, review-due, stale and unverified", () => {
    expect(
      verificationStateFor({ verifiedAt: new Date("2026-12-01"), reviewDueOn: "2027-03-01", updatedAt: new Date("2026-12-01") }, today),
    ).toBe("verified");
    expect(
      verificationStateFor({ verifiedAt: new Date("2026-01-01"), reviewDueOn: "2026-04-01", updatedAt: new Date("2026-01-01") }, today),
    ).toBe("review-due");
    expect(verificationStateFor({ verifiedAt: null, reviewDueOn: null, updatedAt: new Date("2026-08-01") }, today)).toBe("stale");
    expect(verificationStateFor({ verifiedAt: null, reviewDueOn: null, updatedAt: new Date("2026-12-01") }, today)).toBe("unverified");
  });
});

describe("page ownership + verification (C1)", () => {
  it("defaults the owner to the creator and reassigns/clears with view checks", async () => {
    const s = await setup();
    const fresh = await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id);
    expect(fresh.owner).toEqual({ id: s.owner.id, name: "Owner" });
    expect(fresh.verificationState).toBe("unverified");

    await setPageOwner(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, s.member.id);
    expect((await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id)).owner?.id).toBe(s.member.id);

    await expect(setPageOwner(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, s.outsider.id)).rejects.toBeInstanceOf(ValidationError);

    // Restricted page: a member without a grant cannot become owner.
    await setPagePermissions(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, { inheritSpaceAccess: false, grants: [] });
    await expect(setPageOwner(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, s.member.id)).rejects.toBeInstanceOf(ValidationError);

    await setPageOwner(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, null);
    expect((await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id)).owner).toBeNull();
  });

  it("verifies with a default +90d due date, honors explicit dates, and clears by owner only", async () => {
    const s = await setup();
    await setPageOwner(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, s.member.id);

    const verified = await verifyPage(s.memberCtx, s.workspace.id, s.space.key, s.page.id);
    expect(verified.verifiedAt).toBeTruthy();
    const due = new Date(`${verified.reviewDueOn}T00:00:00Z`).getTime();
    expect(due).toBeGreaterThanOrEqual(Date.now() + 89 * 86_400_000);
    expect(due).toBeLessThanOrEqual(Date.now() + 91 * 86_400_000);
    let view = await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id);
    expect(view.verificationState).toBe("verified");
    expect(view.verifiedBy?.id).toBe(s.member.id);

    await verifyPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "2026-01-01");
    view = await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id);
    expect(view.verificationState).toBe("review-due");

    // A non-owner, non-admin member cannot clear it; the owner can.
    const outsiderMember = await createUser({ name: "Second" });
    await createMembership({ workspaceId: s.workspace.id, userId: outsiderMember.id, role: "member" });
    await expect(
      clearPageVerification(s.ctxFor(outsiderMember.id, "member"), s.workspace.id, s.space.key, s.page.id),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await clearPageVerification(s.memberCtx, s.workspace.id, s.space.key, s.page.id);
    view = await getPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id);
    expect(view.verifiedAt).toBeNull();
    expect(view.reviewDueOn).toBeNull();
  });

  it("queues due and stale pages for space admins only", async () => {
    const s = await setup();
    await verifyPage(s.ownerCtx, s.workspace.id, s.space.key, s.page.id, "2026-01-01");
    const [stale] = await db
      .insert(pages)
      .values({
        spaceId: s.space.id,
        title: "Ancient",
        createdBy: s.owner.id,
        ownerId: s.owner.id,
        updatedAt: new Date("2026-01-01T00:00:00Z"),
      })
      .returning({ id: pages.id });
    if (!stale) throw new Error("stale insert failed");
    await createPage(s.ownerCtx, s.workspace.id, s.space.key, { title: "Fresh", parentId: null });

    const queue = await listReviewQueue(s.ownerCtx, s.workspace.id, s.space.key);
    expect(queue.map((item) => item.title).sort()).toEqual(["Ancient", "Handbook"]);
    expect(queue.find((item) => item.pageId === stale.id)?.state).toBe("stale");
    expect(queue.find((item) => item.pageId === s.page.id)?.state).toBe("review-due");

    await expect(listReviewQueue(s.memberCtx, s.workspace.id, s.space.key)).rejects.toBeInstanceOf(ForbiddenError);
    // Workspace-wide queue for the owner-admin sees the same rows.
    expect(await listReviewQueue(s.ownerCtx, s.workspace.id)).toHaveLength(2);
  });
});
