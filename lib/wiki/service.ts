import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { users } from "@/db/schema/identity";
import { issues } from "@/db/schema/issues";
import { mentions } from "@/db/schema/notifications";
import { projects, stars } from "@/db/schema/projects";
import { pageComments, pageDrafts, pageIssueRefs, pages, pageTemplates, pageVersions, spaceMembers, spaces } from "@/db/schema/wiki";
import { memberships } from "@/db/schema/workspaces";
import { diffMentions, parseMentions } from "@/lib/comments/mentions";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { notifyUser } from "@/lib/notifications/bus";
import { assertCan, type Ctx, can, effectiveSpaceAccess, type Resource, type SpaceAccess } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { type IssueRef, issueRefsFromJson, textFromJson } from "./content";
import type {
  CreatePageInput,
  CreateSpaceInput,
  CreateTemplateInput,
  MovePageInput,
  PageCommentInput,
  PublishInput,
  SaveDraftInput,
  UpdateSpaceInput,
} from "./schemas";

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

export async function restoreSpace(ctx: Ctx, workspaceId: string, key: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, key, "space:access");
  await db.update(spaces).set({ archivedAt: null, updatedAt: now() }).where(eq(spaces.id, space.id));
}

/* --------------------------------- page tree --------------------------------- */

export type PageNode = {
  id: string;
  parentId: string | null;
  title: string;
  rank: string | null;
  versionNumber: number | null;
  excerpt: string | null;
  editor: { id: string; name: string } | null;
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
      contentText: pages.contentText,
      versionNumber: pageVersions.versionNumber,
      editorId: pageVersions.authorId,
      editorName: users.name,
      updatedAt: pages.updatedAt,
      archived: sql<boolean>`${pages.archivedAt} is not null`,
    })
    .from(pages)
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .leftJoin(users, eq(users.id, pageVersions.authorId))
    .where(and(eq(pages.spaceId, space.id), isNull(pages.deletedAt)))
    .orderBy(sql`${pages.parentId} ASC NULLS FIRST, ${pages.rank} ASC`);
  return rows.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    title: row.title,
    rank: row.rank,
    versionNumber: row.versionNumber,
    excerpt: row.contentText ? row.contentText.slice(0, 140) : null,
    editor: row.editorId ? { id: row.editorId, name: row.editorName ?? "Unknown" } : null,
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

/* --------------------------------- page view ---------------------------------- */

export type RelatedIssue = {
  key: string;
  projectKey: string;
  number: number;
  title: string;
  status: (typeof issues.$inferSelect)["status"];
};

export type PageView = {
  id: string;
  title: string;
  contentJson: Record<string, unknown> | null;
  contentText: string | null;
  versionNumber: number | null;
  /** Id of the current published version; the base for draft conflict checks. */
  currentVersionId: string | null;
  editor: { id: string; name: string } | null;
  updatedAt: string;
  archived: boolean;
  canEdit: boolean;
  hasDraft: boolean;
  /** Ancestor chain, root first, ending at the page's direct parent. */
  ancestors: { id: string; title: string }[];
  issueRefs: IssueRef[];
  /** Issues referenced in the current version, with live status. */
  issues: RelatedIssue[];
};

export async function getPage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<PageView> {
  const row = await one(
    db
      .select({
        p: pages,
        spaceDefaultAccess: spaces.defaultAccess,
        memberAccess: spaceMembers.access,
        versionNumber: pageVersions.versionNumber,
        contentJson: pageVersions.contentJson,
        authorId: pageVersions.authorId,
        authorName: users.name,
      })
      .from(pages)
      .innerJoin(spaces, eq(spaces.id, pages.spaceId))
      .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
      .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
      .leftJoin(users, eq(users.id, pageVersions.authorId))
      .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.key, spaceKey), eq(pages.id, pageId), isNull(pages.deletedAt)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Page not found");
  const resource: Resource = { workspaceId, space: spaceResource({ defaultAccess: row.spaceDefaultAccess }, row.memberAccess) };
  assertCan(ctx, "page:view", resource);

  // Walk the parent chain for the breadcrumb (wiki trees are shallow).
  const ancestors: { id: string; title: string }[] = [];
  let cursor: { id: string; title: string; parentId: string | null } = {
    id: row.p.id,
    title: row.p.title,
    parentId: row.p.parentId,
  };
  while (cursor.parentId && ancestors.length < 50) {
    const parent = await one(
      db
        .select({ id: pages.id, title: pages.title, parentId: pages.parentId })
        .from(pages)
        .where(and(eq(pages.id, cursor.parentId), isNull(pages.deletedAt)))
        .limit(1),
    );
    if (!parent) break;
    ancestors.unshift({ id: parent.id, title: parent.title });
    cursor = parent;
  }

  const [draft] = await db
    .select({ pageId: pageDrafts.pageId })
    .from(pageDrafts)
    .where(and(eq(pageDrafts.pageId, row.p.id), eq(pageDrafts.userId, ctx.userId)));

  const refs = issueRefsFromJson(row.contentJson ?? {});
  let related: RelatedIssue[] = [];
  if (refs.length) {
    const rows = await db
      .select({ projectKey: projects.key, number: issues.number, title: issues.title, status: issues.status })
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(
        and(
          eq(projects.workspaceId, workspaceId),
          isNull(issues.deletedAt),
          or(...refs.slice(0, 50).map((ref) => and(eq(projects.key, ref.projectKey), eq(issues.number, ref.number)))),
        ),
      );
    related = rows.map((r) => ({
      key: `${r.projectKey}-${r.number}`,
      projectKey: r.projectKey,
      number: r.number,
      title: r.title,
      status: r.status,
    }));
  }

  return {
    id: row.p.id,
    title: row.p.title,
    contentJson: row.contentJson,
    contentText: row.p.contentText,
    versionNumber: row.versionNumber,
    currentVersionId: row.p.currentVersionId,
    editor: row.authorId ? { id: row.authorId, name: row.authorName ?? "Unknown" } : null,
    updatedAt: row.p.updatedAt.toISOString(),
    archived: row.p.archivedAt !== null,
    canEdit: can(ctx, "page:edit", resource),
    hasDraft: Boolean(draft),
    ancestors,
    issueRefs: refs,
    issues: related,
  };
}

export type RecentPageView = {
  id: string;
  spaceId: string;
  spaceKey: string;
  spaceName: string;
  title: string;
  excerpt: string | null;
  editorId: string | null;
  editorName: string | null;
  updatedAt: string;
};

/** Recently updated pages across spaces the caller can at least view. */
export async function recentPages(ctx: Ctx, workspaceId: string, limit = 8): Promise<RecentPageView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select({
      id: pages.id,
      spaceId: spaces.id,
      spaceKey: spaces.key,
      spaceName: spaces.name,
      title: pages.title,
      contentText: pages.contentText,
      editorId: users.id,
      editorName: users.name,
      updatedAt: pages.updatedAt,
      defaultAccess: spaces.defaultAccess,
      memberAccess: spaceMembers.access,
    })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .leftJoin(users, eq(users.id, pageVersions.authorId))
    .where(and(eq(spaces.workspaceId, workspaceId), isNull(spaces.archivedAt), isNull(pages.deletedAt), sql`${pages.archivedAt} is null`))
    .orderBy(desc(pages.updatedAt))
    .limit(limit);
  return rows
    .filter(
      (row) =>
        effectiveSpaceAccess(ctx, { workspaceId, space: spaceResource({ defaultAccess: row.defaultAccess }, row.memberAccess) }) !== "none",
    )
    .map((row) => ({
      id: row.id,
      spaceId: row.spaceId,
      spaceKey: row.spaceKey,
      spaceName: row.spaceName,
      title: row.title,
      excerpt: row.contentText ? row.contentText.slice(0, 140) : null,
      editorId: row.editorId ?? null,
      editorName: row.editorName ?? null,
      updatedAt: row.updatedAt.toISOString(),
    }));
}

export type MyDraftView = {
  pageId: string;
  spaceId: string;
  spaceKey: string;
  spaceName: string;
  pageTitle: string;
  draftTitle: string | null;
  updatedAt: string;
};

export async function listMyDrafts(ctx: Ctx, workspaceId: string): Promise<MyDraftView[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select({
      pageId: pageDrafts.pageId,
      draftTitle: pageDrafts.title,
      updatedAt: pageDrafts.updatedAt,
      spaceId: spaces.id,
      spaceKey: spaces.key,
      spaceName: spaces.name,
      pageTitle: pages.title,
    })
    .from(pageDrafts)
    .innerJoin(pages, eq(pages.id, pageDrafts.pageId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .where(and(eq(pageDrafts.userId, ctx.userId), eq(spaces.workspaceId, workspaceId), isNull(pages.deletedAt), isNull(spaces.archivedAt)))
    .orderBy(desc(pageDrafts.updatedAt));
  return rows.map((row) => ({
    pageId: row.pageId,
    spaceId: row.spaceId,
    spaceKey: row.spaceKey,
    spaceName: row.spaceName,
    pageTitle: row.pageTitle,
    draftTitle: row.draftTitle,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/** Ids of the caller's starred spaces in this workspace. */
export async function starredSpaceIds(ctx: Ctx, workspaceId: string): Promise<string[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select({ id: spaces.id })
    .from(spaces)
    .innerJoin(stars, and(eq(stars.targetId, spaces.id), eq(stars.targetType, "space")))
    .where(and(eq(spaces.workspaceId, workspaceId), eq(stars.userId, ctx.userId), isNull(spaces.archivedAt)));
  return rows.map((row) => row.id);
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
  authorId: string;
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

/** A base version must belong to the page being edited, not another workspace. */
async function assertBaseVersion(pageId: string, baseVersionId?: string | null): Promise<void> {
  if (!baseVersionId) return;
  const [version] = await db
    .select({ id: pageVersions.id })
    .from(pageVersions)
    .where(and(eq(pageVersions.id, baseVersionId), eq(pageVersions.pageId, pageId)))
    .limit(1);
  if (!version) throw new ValidationError("Base version does not belong to this page", { baseVersionId: "invalid" });
}

export async function saveDraft(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, input: SaveDraftInput): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  await pageInSpace(space.id, pageId);
  await assertBaseVersion(pageId, input.baseVersionId);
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
  await assertBaseVersion(pageId, input.baseVersionId);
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
  await syncIssueRefs(workspaceId, page.id, issueRefsFromJson(input.contentJson));
  return { versionNumber, conflict };
}

/** Replaces the page's issue refs with the ones found in the new content. */
async function syncIssueRefs(workspaceId: string, pageId: string, refs: IssueRef[]): Promise<void> {
  await db.delete(pageIssueRefs).where(eq(pageIssueRefs.pageId, pageId));
  if (refs.length === 0) return;
  const rows = await db
    .select({ key: projects.key, number: issues.number, issueId: issues.id })
    .from(issues)
    .innerJoin(projects, eq(issues.projectId, projects.id))
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        inArray(projects.key, [...new Set(refs.map((ref) => ref.projectKey))]),
        inArray(issues.number, [...new Set(refs.map((ref) => ref.number))]),
      ),
    );
  const wanted = new Set(refs.map((ref) => `${ref.projectKey}:${ref.number}`));
  const values = rows.filter((row) => wanted.has(`${row.key}:${row.number}`)).map((row) => ({ pageId, issueId: row.issueId }));
  if (values.length > 0) await db.insert(pageIssueRefs).values(values).onConflictDoNothing();
}

/* --------------------------------- issue backlinks ---------------------------- */

export type PageBacklinkView = { pageId: string; spaceKey: string; title: string };

/** Pages in this workspace that reference the issue ("Mentioned in"), limited to pages the user can view. */
export async function issueBacklinks(ctx: Ctx, workspaceId: string, issueId: string): Promise<PageBacklinkView[]> {
  assertCan(ctx, "issue:view", { workspaceId });
  const [issue] = await db
    .select({ id: issues.id })
    .from(issues)
    .innerJoin(projects, eq(issues.projectId, projects.id))
    .where(and(eq(issues.id, issueId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  if (!issue) throw new NotFoundError("Issue not found");
  const rows = await db
    .select({
      pageId: pages.id,
      title: pages.title,
      spaceKey: spaces.key,
      defaultAccess: spaces.defaultAccess,
      memberAccess: spaceMembers.access,
    })
    .from(pageIssueRefs)
    .innerJoin(pages, eq(pageIssueRefs.pageId, pages.id))
    .innerJoin(spaces, eq(pages.spaceId, spaces.id))
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .where(and(eq(pageIssueRefs.issueId, issueId), isNull(pages.deletedAt), isNull(pages.archivedAt)));
  return rows
    .filter((row) => can(ctx, "page:view", { workspaceId, space: { defaultAccess: row.defaultAccess, memberAccess: row.memberAccess } }))
    .map((row) => ({ pageId: row.pageId, spaceKey: row.spaceKey, title: row.title }));
}

/* ---------------------------------- templates --------------------------------- */

export type TemplateView = {
  id: string;
  name: string;
  description: string | null;
  isBuiltin: boolean;
  contentJson: Record<string, unknown> | null;
  createdAt: string;
};

function toTemplateView(row: {
  id: string;
  name: string;
  description: string | null;
  isBuiltin: boolean;
  contentJson: Record<string, unknown> | null;
  createdAt: Date;
}): TemplateView {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isBuiltin: row.isBuiltin,
    contentJson: row.contentJson,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Workspace templates plus the global built-ins, built-ins first. */
export async function listTemplates(ctx: Ctx, workspaceId: string): Promise<TemplateView[]> {
  assertCan(ctx, "project:view", { workspaceId });
  const rows = await db
    .select()
    .from(pageTemplates)
    .where(or(isNull(pageTemplates.workspaceId), eq(pageTemplates.workspaceId, workspaceId)))
    .orderBy(desc(pageTemplates.isBuiltin), asc(pageTemplates.name));
  return rows.map(toTemplateView);
}

export async function createTemplate(ctx: Ctx, workspaceId: string, input: CreateTemplateInput): Promise<TemplateView> {
  assertCan(ctx, "workspace:manage", { workspaceId });
  const [row] = await db
    .insert(pageTemplates)
    .values({
      workspaceId,
      name: input.name,
      description: input.description,
      contentJson: input.contentJson,
      isBuiltin: false,
      createdBy: ctx.userId,
    })
    .returning();
  if (!row) throw new ValidationError("Template could not be created");
  return toTemplateView(row);
}

export async function listVersions(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<VersionView[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const rows = await db
    .select({
      id: pageVersions.id,
      versionNumber: pageVersions.versionNumber,
      title: pageVersions.title,
      message: pageVersions.message,
      authorId: pageVersions.authorId,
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
    authorId: row.authorId,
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
        authorId: pageVersions.authorId,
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
    authorId: row.authorId,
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

/* -------------------------------- page comments ------------------------------- */

export type PageCommentView = {
  id: string;
  parentCommentId: string | null;
  authorId: string;
  author: string;
  bodyText: string;
  bodyJson: Record<string, unknown>;
  anchor: { from: number; to: number; quote: string } | null;
  resolved: boolean;
  createdAt: string;
  editedAt: string | null;
  replies: PageCommentView[];
};

type PageCommentRow = {
  id: string;
  parentCommentId: string | null;
  authorId: string;
  name: string;
  bodyText: string;
  bodyJson: Record<string, unknown>;
  anchorJson: Record<string, unknown> | null;
  resolvedAt: Date | null;
  createdAt: Date;
  editedAt: Date | null;
};

function commentRowFields() {
  return {
    id: pageComments.id,
    parentCommentId: pageComments.parentCommentId,
    authorId: pageComments.authorId,
    name: users.name,
    bodyText: pageComments.bodyText,
    bodyJson: pageComments.bodyJson,
    anchorJson: pageComments.anchorJson,
    resolvedAt: pageComments.resolvedAt,
    createdAt: pageComments.createdAt,
    editedAt: pageComments.editedAt,
  };
}

function toCommentView(row: PageCommentRow): PageCommentView {
  const anchor = row.anchorJson as { from?: number; to?: number; quote?: string } | null;
  return {
    id: row.id,
    parentCommentId: row.parentCommentId,
    authorId: row.authorId,
    author: row.name,
    bodyText: row.bodyText,
    bodyJson: row.bodyJson,
    anchor:
      anchor && typeof anchor.from === "number" && typeof anchor.to === "number"
        ? { from: anchor.from, to: anchor.to, quote: anchor.quote ?? "" }
        : null,
    resolved: row.resolvedAt !== null,
    createdAt: row.createdAt.toISOString(),
    editedAt: row.editedAt?.toISOString() ?? null,
    replies: [],
  };
}

async function pageCommentInPage(pageId: string, commentId: string) {
  const row = await one(
    db
      .select()
      .from(pageComments)
      .where(and(eq(pageComments.id, commentId), eq(pageComments.pageId, pageId), isNull(pageComments.deletedAt)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Comment not found");
  return row;
}

async function fetchPageComments(pageId: string): Promise<PageCommentRow[]> {
  return db
    .select(commentRowFields())
    .from(pageComments)
    .innerJoin(users, eq(users.id, pageComments.authorId))
    .where(and(eq(pageComments.pageId, pageId), isNull(pageComments.deletedAt)))
    .orderBy(asc(pageComments.createdAt));
}

async function singlePageComment(commentId: string): Promise<PageCommentView | null> {
  const [row] = await db
    .select(commentRowFields())
    .from(pageComments)
    .innerJoin(users, eq(users.id, pageComments.authorId))
    .where(eq(pageComments.id, commentId))
    .limit(1);
  return row ? toCommentView(row) : null;
}

export async function listPageComments(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<PageCommentView[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const rows = await fetchPageComments(page.id);
  const nodes = new Map(rows.map((row) => [row.id, toCommentView(row)]));
  const roots: PageCommentView[] = [];
  for (const row of rows) {
    const node = nodes.get(row.id);
    if (!node) continue;
    const parent = row.parentCommentId ? nodes.get(row.parentCommentId) : undefined;
    if (parent && parent.parentCommentId === null) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

export async function addPageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: PageCommentInput,
): Promise<PageCommentView> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:view");
  const page = await pageInSpace(space.id, pageId);
  const mentioned = (await parseMentions(input.bodyText, workspaceId)).filter((id) => id !== ctx.userId);
  const written = await db.transaction(async (tx) => {
    let parentAuthor: string | null = null;
    if (input.parentCommentId) {
      const parent = await one(
        tx
          .select({ authorId: pageComments.authorId })
          .from(pageComments)
          .where(
            and(
              eq(pageComments.id, input.parentCommentId),
              eq(pageComments.pageId, page.id),
              isNull(pageComments.parentCommentId),
              isNull(pageComments.deletedAt),
            ),
          )
          .limit(1),
      );
      if (!parent) throw new ValidationError("Replies must target a top-level comment on this page", { parentCommentId: "invalid" });
      parentAuthor = parent.authorId;
    }
    const attachmentIds = input.attachmentIds ?? [];
    if (attachmentIds.length > 0) {
      // Files come from the client, so verify they really belong to this page.
      const owned = await tx
        .select({ id: attachments.id })
        .from(attachments)
        .where(and(eq(attachments.workspaceId, workspaceId), eq(attachments.pageId, page.id), inArray(attachments.id, attachmentIds)));
      if (owned.length !== new Set(attachmentIds).size) throw new NotFoundError("Attachment not found");
    }
    const [row] = await tx
      .insert(pageComments)
      .values({
        pageId: page.id,
        authorId: ctx.userId,
        parentCommentId: input.parentCommentId ?? null,
        bodyText: input.bodyText,
        bodyJson: input.bodyJson ?? { type: "doc" },
        anchorJson: input.anchor ? { from: input.anchor.from, to: input.anchor.to, quote: input.anchor.quote } : null,
        anchorVersionId: page.currentVersionId,
      })
      .returning({ id: pageComments.id });
    if (!row) throw new ValidationError("Comment could not be created");
    if (mentioned.length > 0) {
      await tx
        .insert(mentions)
        .values(mentioned.map((userId) => ({ sourceType: "page_comment" as const, sourceId: row.id, userId })))
        .onConflictDoNothing();
    }
    return { id: row.id, parentAuthor };
  });

  const notified = new Set([ctx.userId, ...mentioned]);
  const notices: { userId: string; type: "mentioned" | "replied" | "page_commented" }[] = mentioned.map((userId) => ({
    userId,
    type: "mentioned" as const,
  }));
  if (written.parentAuthor && !notified.has(written.parentAuthor)) {
    notified.add(written.parentAuthor);
    notices.push({ userId: written.parentAuthor, type: "replied" });
  }
  if (page.createdBy !== ctx.userId && !notified.has(page.createdBy)) notices.push({ userId: page.createdBy, type: "page_commented" });
  await Promise.all(
    notices.map((notice) =>
      notifyUser({
        userId: notice.userId,
        workspaceId,
        actorId: ctx.userId,
        type: notice.type,
        pageId: page.id,
        pageCommentId: written.id,
        payload: { excerpt: input.bodyText.slice(0, 200), pageTitle: page.title },
      }),
    ),
  );
  const created = await singlePageComment(written.id);
  if (!created) throw new ValidationError("Comment could not be created");
  return created;
}

export async function updatePageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  commentId: string,
  input: { bodyText: string; bodyJson: Record<string, unknown> | null },
): Promise<PageCommentView> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:view");
  const page = await pageInSpace(space.id, pageId);
  const current = await pageCommentInPage(page.id, commentId);
  if (current.authorId !== ctx.userId) throw new ForbiddenError("Only the author can edit this comment");
  const mentioned = (await parseMentions(input.bodyText, workspaceId)).filter((id) => id !== ctx.userId);
  const added = await db.transaction(async (tx) => {
    const scope = and(eq(mentions.sourceType, "page_comment"), eq(mentions.sourceId, commentId));
    const previous = (await tx.select({ userId: mentions.userId }).from(mentions).where(scope)).map((row) => row.userId);
    const diff = diffMentions(previous, mentioned);
    if (diff.removed.length > 0) await tx.delete(mentions).where(and(scope, inArray(mentions.userId, diff.removed)));
    if (diff.added.length > 0) {
      await tx
        .insert(mentions)
        .values(diff.added.map((userId) => ({ sourceType: "page_comment" as const, sourceId: commentId, userId })))
        .onConflictDoNothing();
    }
    await tx
      .update(pageComments)
      .set({ bodyText: input.bodyText, bodyJson: input.bodyJson ?? { type: "doc" }, editedAt: now() })
      .where(eq(pageComments.id, commentId));
    return diff.added;
  });
  await Promise.all(
    added.map((userId) =>
      notifyUser({
        userId,
        workspaceId,
        actorId: ctx.userId,
        type: "mentioned",
        pageId: page.id,
        pageCommentId: commentId,
        payload: { excerpt: input.bodyText.slice(0, 200), pageTitle: page.title },
      }),
    ),
  );
  const updated = await singlePageComment(commentId);
  if (!updated) throw new NotFoundError("Comment not found");
  return updated;
}

export async function deletePageComment(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, commentId: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:view");
  const page = await pageInSpace(space.id, pageId);
  const current = await pageCommentInPage(page.id, commentId);
  if (current.authorId !== ctx.userId) await spaceByKey(ctx, workspaceId, spaceKey, "space:access");
  await db.update(pageComments).set({ deletedAt: now() }).where(eq(pageComments.id, commentId));
}

export async function resolvePageComment(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  commentId: string,
  resolved: boolean,
): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:view");
  const page = await pageInSpace(space.id, pageId);
  const current = await pageCommentInPage(page.id, commentId);
  if (current.parentCommentId !== null) throw new ValidationError("Only top-level comments can be resolved");
  if (current.authorId !== ctx.userId) await spaceByKey(ctx, workspaceId, spaceKey, "space:access");
  await db
    .update(pageComments)
    .set({ resolvedAt: resolved ? now() : null, resolvedBy: resolved ? ctx.userId : null })
    .where(eq(pageComments.id, commentId));
}
