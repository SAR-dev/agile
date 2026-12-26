import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pagePermissions, pages } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import { loadSpace, pageInSpace, spaceResource } from "./shared";
import type { PagePermissionView } from "./types";

export type SetPagePermissionsInput = {
  inheritSpaceAccess: boolean;
  grants: { userId: string; access: "view" | "edit" }[];
};

/**
 * Replaces a page's restriction state: either it inherits space access again
 * (grants are cleared) or it is restricted to exactly the given grants.
 * Space admins only; grant targets must be workspace members.
 */
export async function setPagePermissions(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: SetPagePermissionsInput,
): Promise<PagePermissionView[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "space:access", { workspaceId, space: spaceResource(space, memberAccess) });
  const page = await pageInSpace(space.id, pageId);

  const grants = input.inheritSpaceAccess ? [] : input.grants;
  if (grants.length > 0) {
    const memberRows = await db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.workspaceId, workspaceId),
          inArray(
            memberships.userId,
            grants.map((grant) => grant.userId),
          ),
        ),
      );
    const known = new Set(memberRows.map((row) => row.userId));
    if (grants.some((grant) => !known.has(grant.userId))) {
      throw new ValidationError("Grants must be workspace members", { grants: "unknown user" });
    }
  }

  await db.transaction(async (tx) => {
    // Serialize concurrent ACL rewrites for this page.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`page-acl:${page.id}`}))`);
    await tx.update(pages).set({ inheritSpaceAccess: input.inheritSpaceAccess, updatedAt: now() }).where(eq(pages.id, page.id));
    await tx.delete(pagePermissions).where(eq(pagePermissions.pageId, page.id));
    if (grants.length > 0) {
      await tx.insert(pagePermissions).values(grants.map((grant) => ({ pageId: page.id, userId: grant.userId, access: grant.access })));
    }
  });

  if (input.inheritSpaceAccess) return [];
  const rows = await db
    .select({
      userId: pagePermissions.userId,
      name: users.name,
      email: users.email,
      avatarKey: users.avatarKey,
      access: pagePermissions.access,
    })
    .from(pagePermissions)
    .innerJoin(users, eq(users.id, pagePermissions.userId))
    .where(eq(pagePermissions.pageId, page.id))
    .orderBy(users.name);
  return rows.flatMap((row) =>
    row.access === "view" || row.access === "edit"
      ? [{ userId: row.userId, name: row.name, email: row.email, avatarUrl: avatarSrc(row.userId, row.avatarKey), access: row.access }]
      : [],
  );
}

export type { PagePermissionView };
