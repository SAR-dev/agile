import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { isUniqueViolation } from "@/lib/db/unique";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, effectiveSpaceAccess, isOwnerIn } from "@/lib/permissions/can";
import { pageVisibleSql } from "@/lib/permissions/page-sql";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import type { CreateSpaceInput, UpdateSpaceInput } from "./schemas";
import { spaceByKey, spaceResource, toSpaceView } from "./shared";
import type { SpaceDetail, SpaceView } from "./types";

export async function listSpaces(ctx: Ctx, workspaceId: string): Promise<SpaceView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select({
      s: spaces,
      memberAccess: spaceMembers.access,
      pageCount: sql`count(${pages.id}) filter (where ${pages.deletedAt} is null)`.mapWith(Number),
    })
    .from(spaces)
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .leftJoin(pages, eq(pages.spaceId, spaces.id))
    .where(and(eq(spaces.workspaceId, workspaceId), isNull(spaces.archivedAt)))
    .groupBy(spaces.id, spaceMembers.access)
    .orderBy(asc(spaces.key));
  return rows.map((row) => toSpaceView(ctx, row));
}

export async function getSpace(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  action: "page:view" | "space:access" = "page:view",
): Promise<SpaceDetail> {
  const space = await spaceByKey(ctx, workspaceId, key, action);
  const [countRow] = await db
    .select({ pageCount: sql`count(${pages.id}) filter (where ${pages.deletedAt} is null)`.mapWith(Number) })
    .from(pages)
    .where(eq(pages.spaceId, space.id));
  const [own] = await db
    .select({ access: spaceMembers.access })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, space.id), eq(spaceMembers.userId, ctx.userId)))
    .limit(1);
  const access = effectiveSpaceAccess(ctx, { workspaceId, space: spaceResource(space, own?.access ?? null) });
  // The member list (with emails) and archived titles are settings data: space admins only.
  const isAdmin = access === "admin";
  const memberRows = isAdmin
    ? await db
        .select({ userId: users.id, name: users.name, email: users.email, avatarKey: users.avatarKey, access: spaceMembers.access })
        .from(spaceMembers)
        .innerJoin(users, eq(users.id, spaceMembers.userId))
        .where(and(eq(spaceMembers.spaceId, space.id), isNull(users.deactivatedAt)))
        .orderBy(asc(users.name))
    : [];
  const archivedRows = isAdmin
    ? await db
        .select({ id: pages.id, title: pages.title })
        .from(pages)
        .where(
          and(
            eq(pages.spaceId, space.id),
            isNull(pages.deletedAt),
            sql`${pages.archivedAt} is not null`,
            // Being a space admin does not open a restricted page.
            isOwnerIn(ctx, workspaceId) ? undefined : pageVisibleSql(pages.id, workspaceId, ctx.userId),
          ),
        )
        .orderBy(asc(pages.title))
    : [];
  return {
    ...toSpaceView(ctx, { s: space, memberAccess: null, pageCount: countRow?.pageCount ?? 0 }),
    // The current user's member row (or workspace-owner admin) must survive, not the default.
    access,
    members: memberRows.map((row) => ({
      userId: row.userId,
      name: row.name,
      email: row.email,
      avatarUrl: avatarSrc(row.userId, row.avatarKey),
      access: row.access,
    })),
    archivedPages: archivedRows,
  };
}

export async function createSpace(ctx: Ctx, workspaceId: string, input: CreateSpaceInput): Promise<SpaceView> {
  assertCan(ctx, "space:create", { workspaceId });
  const duplicate = await one(
    db
      .select({ id: spaces.id })
      .from(spaces)
      .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.key, input.key))),
  );
  if (duplicate) throw new ValidationError("A space with this key already exists");
  let row: typeof spaces.$inferSelect | undefined;
  try {
    [row] = await db
      .insert(spaces)
      .values({ workspaceId, key: input.key, name: input.name, description: input.description, createdBy: ctx.userId })
      .returning();
  } catch (error) {
    if (isUniqueViolation(error)) throw new ValidationError("A space with this key already exists");
    throw error;
  }
  if (!row) throw new ValidationError("Space could not be created");
  return toSpaceView(ctx, { s: row, memberAccess: null, pageCount: 0 });
}

export async function updateSpace(ctx: Ctx, workspaceId: string, key: string, input: UpdateSpaceInput): Promise<SpaceView> {
  const space = await spaceByKey(ctx, workspaceId, key, "space:access");
  const patch: Record<string, unknown> = { updatedAt: now() };
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.icon !== undefined) patch.icon = input.icon;
  if (input.defaultAccess !== undefined) patch.defaultAccess = input.defaultAccess;
  const [row] = await db.update(spaces).set(patch).where(eq(spaces.id, space.id)).returning();
  if (!row) throw new ValidationError("Space could not be updated");
  return toSpaceView(ctx, { s: row, memberAccess: null, pageCount: 0 });
}

async function workspaceMemberExists(workspaceId: string, userId: string): Promise<boolean> {
  const row = await one(
    db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.workspaceId, workspaceId), eq(memberships.userId, userId))),
  );
  return row !== undefined;
}

export async function setSpaceMember(
  ctx: Ctx,
  workspaceId: string,
  key: string,
  userId: string,
  access: "view" | "edit" | "admin",
): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, key, "space:access");
  if (!(await workspaceMemberExists(workspaceId, userId))) throw new NotFoundError("Workspace member not found");
  await db
    .insert(spaceMembers)
    .values({ spaceId: space.id, userId, access })
    .onConflictDoUpdate({ target: [spaceMembers.spaceId, spaceMembers.userId], set: { access } });
}

export async function removeSpaceMember(ctx: Ctx, workspaceId: string, key: string, userId: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, key, "space:access");
  await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, space.id), eq(spaceMembers.userId, userId)));
}

export async function archiveSpace(ctx: Ctx, workspaceId: string, key: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, key, "space:access");
  await db.update(spaces).set({ archivedAt: now(), updatedAt: now() }).where(eq(spaces.id, space.id));
}

export async function restoreSpace(ctx: Ctx, workspaceId: string, key: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, key, "space:access");
  await db.update(spaces).set({ archivedAt: null, updatedAt: now() }).where(eq(spaces.id, space.id));
}
