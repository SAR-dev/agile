import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { issues } from "@/db/schema/issues";
import { projects, stars } from "@/db/schema/projects";
import { pageDrafts, pageIssueRefs, pages, pageVersions, spaceMembers, spaces } from "@/db/schema/wiki";
import { one } from "@/lib/db/one";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, can, effectiveSpaceAccess, type Resource } from "@/lib/permissions/can";
import { issueRefsFromJson } from "./content";
import { spaceResource } from "./shared";
import type { MyDraftView, PageBacklinkView, PageView, RecentPageView, RelatedIssue } from "./types";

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

export async function starredSpaceIds(ctx: Ctx, workspaceId: string): Promise<string[]> {
  assertCan(ctx, "workspace:view", { workspaceId });
  const rows = await db
    .select({ id: spaces.id })
    .from(spaces)
    .innerJoin(stars, and(eq(stars.targetId, spaces.id), eq(stars.targetType, "space")))
    .where(and(eq(spaces.workspaceId, workspaceId), eq(stars.userId, ctx.userId), isNull(spaces.archivedAt)));
  return rows.map((row) => row.id);
}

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
