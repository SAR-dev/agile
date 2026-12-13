import { and, asc, desc, eq, inArray, isNull, lt, lte, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, can, effectiveSpaceAccess } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { loadSpace, pageAccessOf, pageWithSpace, spaceResource } from "./shared";

const PageOwner = alias(users, "page_owner");

import type { VerificationState } from "./verification-state";
import { nextReviewDueOn, STALE_AFTER_DAYS, verificationStateFor } from "./verification-state";

/**
 * Page ownership + verification (C1). Editors assign owners and mark pages
 * verified; clearing verification is reserved to the owner or a space admin.
 * The review queue lists, for spaces the caller administers, pages whose
 * review due date passed or that were never verified and have gone stale.
 */
export type ReviewQueueItem = {
  pageId: string;
  title: string;
  spaceKey: string;
  spaceName: string;
  owner: { id: string; name: string } | null;
  state: VerificationState;
  dueOn: string | null;
  updatedAt: string;
};

async function loadSpaceRow(ctx: Ctx, workspaceId: string, spaceKey: string) {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  return { space, memberAccess };
}

/** Assigns (or clears, with null) the accountable page owner. Caller needs page:edit. */
export async function setPageOwner(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  ownerId: string | null,
): Promise<{ ownerId: string | null }> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  if (ownerId !== null) {
    const { space, memberAccess } = await loadSpaceRow(ctx, workspaceId, spaceKey);
    const [membership] = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, ownerId)))
      .limit(1);
    if (!membership) throw new ValidationError("Owner must be a workspace member", { ownerId: "invalid" });
    const [targetMember] = await db
      .select({ access: spaceMembers.access })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, space.id), eq(spaceMembers.userId, ownerId)))
      .limit(1);
    const [grant] = await db
      .select({ access: pagePermissions.access })
      .from(pagePermissions)
      .where(and(eq(pagePermissions.pageId, page.id), eq(pagePermissions.userId, ownerId)))
      .limit(1);
    const targetCtx: Ctx = {
      userId: ownerId,
      memberships: new Map([[workspaceId, membership.role]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole:
        (await one(db.select({ systemRole: users.systemRole }).from(users).where(eq(users.id, ownerId)).limit(1)))?.systemRole ?? "user",
    };
    const access = pageAccessOf(targetCtx, workspaceId, {
      space,
      memberAccess: targetMember?.access ?? null,
      inheritSpaceAccess: page.inheritSpaceAccess,
      grantAccess: grant?.access ?? null,
    });
    void memberAccess;
    if (access === "none") {
      throw new ValidationError("Owner must be able to view this page", { ownerId: "cannot_view_page" });
    }
  }
  // Ownership is metadata: do not touch updatedAt, or reassigning would reset the stale-content clock (C2).
  await db.update(pages).set({ ownerId }).where(eq(pages.id, page.id));
  return { ownerId };
}

/** Marks a page verified by the caller. `reviewDueOn`: omitted = +90 days, null = no due date, string = that date. */
export async function verifyPage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  reviewDueOn?: string | null,
): Promise<{ verifiedAt: string; reviewDueOn: string | null }> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  let due: string | null;
  if (reviewDueOn === undefined) due = nextReviewDueOn();
  else if (reviewDueOn === null) due = null;
  else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewDueOn)) {
      throw new ValidationError("Review due date must be an ISO date", { reviewDueOn: "invalid" });
    }
    due = reviewDueOn;
  }
  const at = now();
  await db.update(pages).set({ verifiedById: ctx.userId, verifiedAt: at, reviewDueOn: due, updatedAt: at }).where(eq(pages.id, page.id));
  return { verifiedAt: at.toISOString(), reviewDueOn: due };
}

/** Clears verification. Only the page owner or a space admin may. */
export async function clearPageVerification(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const { space, memberAccess } = await loadSpaceRow(ctx, workspaceId, spaceKey);
  const isSpaceAdmin = can(ctx, "space:access", { workspaceId, space: spaceResource(space, memberAccess) });
  if (page.ownerId !== ctx.userId && !isSpaceAdmin) throw new ForbiddenError("Forbidden");
  await db.update(pages).set({ verifiedById: null, verifiedAt: null, reviewDueOn: null }).where(eq(pages.id, page.id));
}

export async function administeredSpaceIds(ctx: Ctx, workspaceId: string): Promise<string[]> {
  const rows = await db
    .select({ id: spaces.id, defaultAccess: spaces.defaultAccess, memberAccess: spaceMembers.access })
    .from(spaces)
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .where(and(eq(spaces.workspaceId, workspaceId), isNull(spaces.archivedAt)));
  return rows
    .filter((row) => effectiveSpaceAccess(ctx, { workspaceId, space: spaceResource(row, row.memberAccess) }) === "admin")
    .map((row) => row.id);
}

/** Pages due for review across the spaces the caller administers (optionally one space). */
export async function listReviewQueue(ctx: Ctx, workspaceId: string, spaceKey?: string): Promise<ReviewQueueItem[]> {
  let spaceIds: string[];
  if (spaceKey) {
    const { space, memberAccess } = await loadSpaceRow(ctx, workspaceId, spaceKey);
    assertCan(ctx, "space:access", { workspaceId, space: spaceResource(space, memberAccess) });
    spaceIds = [space.id];
  } else {
    spaceIds = await administeredSpaceIds(ctx, workspaceId);
  }
  if (spaceIds.length === 0) return [];
  const today = now().toISOString().slice(0, 10);
  const staleBefore = new Date(now().getTime() - STALE_AFTER_DAYS * 86_400_000);
  const rows = await db
    .select({
      pageId: pages.id,
      title: pages.title,
      spaceKey: spaces.key,
      spaceName: spaces.name,
      ownerId: pages.ownerId,
      ownerName: PageOwner.name,
      verifiedAt: pages.verifiedAt,
      reviewDueOn: pages.reviewDueOn,
      updatedAt: pages.updatedAt,
    })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(PageOwner, eq(PageOwner.id, pages.ownerId))
    .where(
      and(
        inArray(pages.spaceId, spaceIds),
        isNull(pages.deletedAt),
        isNull(pages.archivedAt),
        or(lt(pages.reviewDueOn, today), and(isNull(pages.verifiedAt), lte(pages.updatedAt, staleBefore))),
      ),
    )
    .orderBy(asc(pages.reviewDueOn), desc(pages.updatedAt))
    .limit(200);
  return rows.map((row) => ({
    pageId: row.pageId,
    title: row.title,
    spaceKey: row.spaceKey,
    spaceName: row.spaceName,
    owner: row.ownerId ? { id: row.ownerId, name: row.ownerName ?? "Unknown" } : null,
    state: verificationStateFor({ verifiedAt: row.verifiedAt, reviewDueOn: row.reviewDueOn, updatedAt: row.updatedAt }),
    dueOn: row.reviewDueOn,
    updatedAt: row.updatedAt.toISOString(),
  }));
}
