import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pageDrafts, pages, pageVersions, spaceMembers, spaces } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, effectiveSpaceAccess, type Resource, type SpaceAccess } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { textFromJson } from "./content";
import type { CreatePageInput, CreateSpaceInput, MovePageInput, PublishInput, SaveDraftInput, UpdateSpaceInput } from "./schemas";

const one = async <T>(q: Promise<T[]>): Promise<T | undefined> => (await q)[0];

/* ----------------------------------- spaces ---------------------------------- */

export type SpaceView = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  icon: string | null;
  defaultAccess: SpaceAccess;
  access: SpaceAccess;
  archived: boolean;
  pageCount: number;
  updatedAt: string;
};

export type SpaceMemberView = { userId: string; name: string; email: string; access: SpaceAccess | null };

export type SpaceDetail = SpaceView & { members: SpaceMemberView[]; archivedPages: { id: string; title: string }[] };

function spaceResource(space: { defaultAccess: SpaceAccess }, memberAccess: SpaceAccess | null): Resource["space"] {
  return { defaultAccess: space.defaultAccess, memberAccess };
}

async function spaceByKey(ctx: Ctx, workspaceId: string, key: string, action: "page:view" | "page:edit" | "space:access") {
  const row = await one(
    db
      .select({ s: spaces, memberAccess: spaceMembers.access })
      .from(spaces)
      .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
      .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.key, key)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Space not found");
  const resource: Resource = { workspaceId, space: spaceResource(row.s, row.memberAccess) };
  assertCan(ctx, action, resource);
  return row.s;
}

function toSpaceView(ctx: Ctx, row: { s: typeof spaces.$inferSelect; memberAccess: SpaceAccess | null; pageCount: number }): SpaceView {
  const resource: Resource = { workspaceId: row.s.workspaceId, space: spaceResource(row.s, row.memberAccess) };
  return {
    id: row.s.id,
    key: row.s.key,
    name: row.s.name,
    description: row.s.description,
    icon: row.s.icon,
    defaultAccess: row.s.defaultAccess,
    access: effectiveSpaceAccess(ctx, resource),
    archived: row.s.archivedAt !== null,
    pageCount: row.pageCount,
    updatedAt: row.s.updatedAt.toISOString(),
  };
}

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
  const memberRows = await db
    .select({ userId: users.id, name: users.name, email: users.email, access: spaceMembers.access })
    .from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(and(eq(spaceMembers.spaceId, space.id), isNull(users.deactivatedAt)))
    .orderBy(asc(users.name));
  const archivedRows = await db
    .select({ id: pages.id, title: pages.title })
    .from(pages)
    .where(and(eq(pages.spaceId, space.id), isNull(pages.deletedAt), sql`${pages.archivedAt} is not null`))
    .orderBy(asc(pages.title));
  return {
    ...toSpaceView(ctx, { s: space, memberAccess: null, pageCount: countRow?.pageCount ?? 0 }),
    // The current user's member row (or workspace-owner admin) must survive, not the default.
    access: effectiveSpaceAccess(ctx, {
      workspaceId,
      space: spaceResource(space, memberRows.find((row) => row.userId === ctx.userId)?.access ?? null),
    }),
    members: memberRows.map((row) => ({ userId: row.userId, name: row.name, email: row.email, access: row.access })),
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
  const [row] = await db
    .insert(spaces)
    .values({ workspaceId, key: input.key, name: input.name, description: input.description, createdBy: ctx.userId })
    .returning();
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

/* --------------------------------- page tree --------------------------------- */

export type PageNode = {
  id: string;
  parentId: string | null;
  title: string;
  rank: string | null;
  versionNumber: number | null;
  updatedAt: string;
  archived: boolean;
};

export async function listTree(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<PageNode[]> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:view");
  const rows = await db
    .select({
      id: pages.id,
      parentId: pages.parentId,
      title: pages.title,
      rank: pages.rank,
      versionNumber: pageVersions.versionNumber,
      updatedAt: pages.updatedAt,
      archived: sql<boolean>`${pages.archivedAt} is not null`,
    })
    .from(pages)
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .where(and(eq(pages.spaceId, space.id), isNull(pages.deletedAt)))
    .orderBy(sql`${pages.parentId} ASC NULLS FIRST, ${pages.rank} ASC`);
  return rows.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    title: row.title,
    rank: row.rank,
    versionNumber: row.versionNumber,
    updatedAt: row.updatedAt.toISOString(),
    archived: row.archived,
  }));
}

async function pageInSpace(spaceId: string, pageId: string) {
  const page = await one(
    db
      .select()
      .from(pages)
      .where(and(eq(pages.id, pageId), isNull(pages.deletedAt))),
  );
  if (!page || page.spaceId !== spaceId) throw new NotFoundError("Page not found");
  return page;
}

export async function createPage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  input: CreatePageInput,
): Promise<{ id: string; title: string }> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  let parentId: string | null = null;
  if (input.parentId) {
    parentId = (await pageInSpace(space.id, input.parentId)).id;
  }
  const siblings = await db
    .select({ rank: pages.rank })
    .from(pages)
    .where(
      and(eq(pages.spaceId, space.id), parentId === null ? isNull(pages.parentId) : eq(pages.parentId, parentId), isNull(pages.deletedAt)),
    );
  const lastRank =
    siblings
      .map((row) => row.rank ?? "")
      .sort()
      .at(-1) || null;
  const [row] = await db
    .insert(pages)
    .values({ spaceId: space.id, parentId, title: input.title, rank: rankBetween(lastRank, null), createdBy: ctx.userId })
    .returning({ id: pages.id });
  return { id: row.id, title: input.title };
}

export async function renamePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, title: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  await db.update(pages).set({ title, updatedAt: now() }).where(eq(pages.id, page.id));
}

/** True when `pageId` is an ancestor of `candidateId` (i.e. moving candidate under pageId would create a cycle). */
async function isAncestorOf(pageId: string, candidateId: string): Promise<boolean> {
  const rows = await db
    .select({ hit: sql<number>`1` })
    .from(pages)
    .where(
      sql`EXISTS (
        WITH RECURSIVE ancestors AS (
          SELECT id, parent_id FROM ${pages} WHERE id = ${candidateId}
          UNION ALL
          SELECT p.id, p.parent_id FROM ${pages} p JOIN ancestors a ON p.id = a.parent_id
        )
        SELECT 1 FROM ancestors WHERE id = ${pageId}
      )`,
    )
    .limit(1);
  return rows.length > 0;
}

export async function movePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, input: MovePageInput): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);

  let newParentId: string | null = null;
  if (input.parentId) {
    if (input.parentId === page.id) throw new ValidationError("A page cannot be its own parent");
    const parent = await pageInSpace(space.id, input.parentId);
    if (await isAncestorOf(page.id, parent.id)) throw new ValidationError("Cannot move a page under its own subpage");
    newParentId = parent.id;
  }

  const siblingRows = await db
    .select({ id: pages.id, rank: pages.rank })
    .from(pages)
    .where(
      and(
        eq(pages.spaceId, space.id),
        newParentId === null ? isNull(pages.parentId) : eq(pages.parentId, newParentId),
        isNull(pages.deletedAt),
      ),
    );
  const siblings = siblingRows.filter((row) => row.id !== page.id).sort((a, b) => ((a.rank ?? "") < (b.rank ?? "") ? -1 : 1));
  let beforeRank: string | null = null;
  let afterRank: string | null = null;
  if (input.beforeId) {
    const index = siblings.findIndex((row) => row.id === input.beforeId);
    if (index === -1) throw new ValidationError("Move target not found in this space");
    beforeRank = siblings.slice(0, index).at(-1)?.rank ?? null;
    afterRank = siblings[index].rank ?? null;
  } else {
    beforeRank = siblings.at(-1)?.rank ?? null;
  }
  await db
    .update(pages)
    .set({ parentId: newParentId, rank: rankBetween(beforeRank, afterRank), updatedAt: now() })
    .where(eq(pages.id, page.id));
}

export async function archivePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  await db.update(pages).set({ archivedAt: now(), updatedAt: now() }).where(eq(pages.id, page.id));
}

export async function restorePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  await db.update(pages).set({ archivedAt: null, updatedAt: now() }).where(eq(pages.id, page.id));
}

/* ------------------------------- drafts & versions ------------------------------ */

export type DraftView = {
  title: string | null;
  contentJson: Record<string, unknown> | null;
  baseVersionId: string | null;
  updatedAt: string;
};

export type PublishResult = { versionNumber: number; conflict: boolean };

export type VersionView = {
  id: string;
  versionNumber: number;
  title: string;
  message: string | null;
  author: string;
  createdAt: string;
};

export type VersionDetail = VersionView & { contentJson: Record<string, unknown> };

async function pageWithSpace(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, action: "page:view" | "page:edit") {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, action);
  return pageInSpace(space.id, pageId);
}

export async function getDraft(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<DraftView | null> {
  await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const [row] = await db
    .select()
    .from(pageDrafts)
    .where(and(eq(pageDrafts.pageId, pageId), eq(pageDrafts.userId, ctx.userId)));
  if (!row) return null;
  return { title: row.title, contentJson: row.contentJson, baseVersionId: row.baseVersionId, updatedAt: row.updatedAt.toISOString() };
}

export async function saveDraft(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, input: SaveDraftInput): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  await pageInSpace(space.id, pageId);
  const values = { title: input.title, contentJson: input.contentJson, baseVersionId: input.baseVersionId, updatedAt: now() };
  await db
    .insert(pageDrafts)
    .values({ pageId, userId: ctx.userId, ...values })
    .onConflictDoUpdate({ target: [pageDrafts.pageId, pageDrafts.userId], set: values });
}

export async function discardDraft(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  await pageInSpace(space.id, pageId);
  await db.delete(pageDrafts).where(and(eq(pageDrafts.pageId, pageId), eq(pageDrafts.userId, ctx.userId)));
}

/**
 * Last-write-wins publish: always creates the next version, but flags a
 * conflict when the version the editor started from is no longer current.
 */
export async function publish(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: PublishInput,
): Promise<PublishResult> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  const conflict = page.currentVersionId !== input.baseVersionId;

  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${pageVersions.versionNumber}), 0)::int` })
    .from(pageVersions)
    .where(eq(pageVersions.pageId, page.id));
  const versionNumber = (maxRow?.max ?? 0) + 1;
  const [version] = await db
    .insert(pageVersions)
    .values({
      pageId: page.id,
      versionNumber,
      title: input.title,
      contentJson: input.contentJson,
      authorId: ctx.userId,
      message: input.message,
    })
    .returning({ id: pageVersions.id });
  if (!version) throw new ValidationError("Version could not be created");

  await db
    .update(pages)
    .set({
      title: input.title,
      currentVersionId: version.id,
      contentText: textFromJson(input.contentJson),
      updatedAt: now(),
    })
    .where(eq(pages.id, page.id));
  await db.delete(pageDrafts).where(and(eq(pageDrafts.pageId, page.id), eq(pageDrafts.userId, ctx.userId)));
  return { versionNumber, conflict };
}

export async function listVersions(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<VersionView[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const rows = await db
    .select({
      id: pageVersions.id,
      versionNumber: pageVersions.versionNumber,
      title: pageVersions.title,
      message: pageVersions.message,
      name: users.name,
      createdAt: pageVersions.createdAt,
    })
    .from(pageVersions)
    .innerJoin(users, eq(users.id, pageVersions.authorId))
    .where(eq(pageVersions.pageId, page.id))
    .orderBy(desc(pageVersions.versionNumber));
  return rows.map((row) => ({
    id: row.id,
    versionNumber: row.versionNumber,
    title: row.title,
    message: row.message,
    author: row.name,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function getVersion(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  versionNumber: number,
): Promise<VersionDetail> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const row = await one(
    db
      .select({
        id: pageVersions.id,
        versionNumber: pageVersions.versionNumber,
        title: pageVersions.title,
        message: pageVersions.message,
        contentJson: pageVersions.contentJson,
        name: users.name,
        createdAt: pageVersions.createdAt,
      })
      .from(pageVersions)
      .innerJoin(users, eq(users.id, pageVersions.authorId))
      .where(and(eq(pageVersions.pageId, page.id), eq(pageVersions.versionNumber, versionNumber)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Version not found");
  return {
    id: row.id,
    versionNumber: row.versionNumber,
    title: row.title,
    message: row.message,
    author: row.name,
    createdAt: row.createdAt.toISOString(),
    contentJson: row.contentJson,
  };
}

/** Restoring copies an old version into a new one so history stays append-only. */
export async function restoreVersion(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  versionNumber: number,
): Promise<PublishResult> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  const old = await one(
    db
      .select()
      .from(pageVersions)
      .where(and(eq(pageVersions.pageId, page.id), eq(pageVersions.versionNumber, versionNumber)))
      .limit(1),
  );
  if (!old) throw new NotFoundError("Version not found");

  const [maxRow] = await db
    .select({ max: sql<number>`coalesce(max(${pageVersions.versionNumber}), 0)::int` })
    .from(pageVersions)
    .where(eq(pageVersions.pageId, page.id));
  const next = (maxRow?.max ?? 0) + 1;
  const [version] = await db
    .insert(pageVersions)
    .values({
      pageId: page.id,
      versionNumber: next,
      title: old.title,
      contentJson: old.contentJson,
      authorId: ctx.userId,
      message: `Restored version ${versionNumber}`,
    })
    .returning({ id: pageVersions.id });
  if (!version) throw new ValidationError("Version could not be created");
  await db
    .update(pages)
    .set({ title: old.title, currentVersionId: version.id, contentText: textFromJson(old.contentJson), updatedAt: now() })
    .where(eq(pages.id, page.id));
  return { versionNumber: next, conflict: false };
}
