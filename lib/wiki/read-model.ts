import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { projects, stars } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pageDailyViews, pageDrafts, pagePermissions, pages, pageTicketRefs, pageVersions, spaceMembers, spaces } from "@/db/schema/wiki";
import { statuses as ST } from "@/db/schema/workspaces";
import { one } from "@/lib/db/one";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, can, isOwnerIn, type Resource } from "@/lib/permissions/can";
import { projectVisibleSql } from "@/lib/permissions/project-sql";
import { avatarSrc } from "@/lib/profile/avatar";
import { ticketRefsFromJson } from "./content";
import { pageReactionCounts } from "./reactions";
import { pageAccessOf, resolvePageAccess, spaceResource } from "./shared";
import type { MyDraftView, PageBacklinkView, PagePermissionView, PageView, RecentPageView, RelatedTicket } from "./types";
import { verificationStateFor } from "./verification-state";

const PageOwner = alias(users, "page_owner");
const PageVerifier = alias(users, "page_verifier");

export async function getPage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  options: { countView?: boolean } = {},
): Promise<PageView> {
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
        authorAvatarKey: users.avatarKey,
        ownerName: PageOwner.name,
        verifierName: PageVerifier.name,
      })
      .from(pages)
      .innerJoin(spaces, eq(spaces.id, pages.spaceId))
      .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
      .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
      .leftJoin(users, eq(users.id, pageVersions.authorId))
      .leftJoin(PageOwner, eq(PageOwner.id, pages.ownerId))
      .leftJoin(PageVerifier, eq(PageVerifier.id, pages.verifiedById))
      .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.key, spaceKey), eq(pages.id, pageId), isNull(pages.deletedAt)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Page not found");
  const pageAccess = await resolvePageAccess(ctx, workspaceId, { defaultAccess: row.spaceDefaultAccess }, row.memberAccess, row.p);
  const resource: Resource = { workspaceId, space: spaceResource({ defaultAccess: row.spaceDefaultAccess }, row.memberAccess), pageAccess };
  assertCan(ctx, "page:view", resource);

  // Count this view against today's bucket (no per-user tracking), then total it.
  // Only the reading route counts: history, print, edit, export and API reads pass countView: false.
  const today = new Date().toISOString().slice(0, 10);
  if (options.countView ?? true) {
    await db
      .insert(pageDailyViews)
      .values({ pageId: row.p.id, day: today, views: 1 })
      .onConflictDoUpdate({ target: [pageDailyViews.pageId, pageDailyViews.day], set: { views: sql`${pageDailyViews.views} + 1` } });
  }
  const [sumRow] = await db
    .select({ total: sql<number>`coalesce(sum(${pageDailyViews.views}), 0)::int` })
    .from(pageDailyViews)
    .where(eq(pageDailyViews.pageId, row.p.id));
  const viewCount = sumRow?.total ?? 0;
  const reactions = await pageReactionCounts(row.p.id, ctx.userId);

  // Restrictions are manageable by space admins; expose current grants only to them.
  let pagePermissionsList: PagePermissionView[] = [];
  if (can(ctx, "space:access", resource)) {
    const grants = await db
      .select({
        userId: pagePermissions.userId,
        name: users.name,
        email: users.email,
        avatarKey: users.avatarKey,
        access: pagePermissions.access,
      })
      .from(pagePermissions)
      .innerJoin(users, eq(users.id, pagePermissions.userId))
      .where(eq(pagePermissions.pageId, row.p.id))
      .orderBy(users.name);
    pagePermissionsList = grants.flatMap((g) =>
      g.access === "view" || g.access === "edit"
        ? [{ userId: g.userId, name: g.name, email: g.email, avatarUrl: avatarSrc(g.userId, g.avatarKey), access: g.access }]
        : [],
    );
  }

  // Walk the parent chain for the breadcrumb in one recursive query
  // (wiki trees are shallow; depth capped at 50 like the old loop).
  const ancestors: { id: string; title: string }[] = [];
  const chainResult = await db.execute(sql`
    with recursive chain(id, title, parent_id, inherit_space_access, depth) as (
      select ${pages.id}, ${pages.title}, ${pages.parentId}, ${pages.inheritSpaceAccess}, 0
      from ${pages} where ${pages.id} = ${row.p.id}
      union all
      select parent.id, parent.title, parent.parent_id, parent.inherit_space_access, chain.depth + 1
      from chain
      join ${pages} parent on parent.id = chain.parent_id
      where parent.deleted_at is null and chain.depth < 50
    )
    select id, title, parent_id, inherit_space_access, depth from chain order by depth desc
  `);
  const chainRows = (
    chainResult as unknown as {
      rows: { id: string; title: string; parent_id: string | null; inherit_space_access: boolean; depth: number }[];
    }
  ).rows;
  for (const ancestor of chainRows) {
    if (ancestor.depth === 0) continue;
    // Restricted ancestors the caller cannot open contribute no crumb
    // (higher ancestors still do).
    const access = await resolvePageAccess(ctx, workspaceId, { defaultAccess: row.spaceDefaultAccess }, row.memberAccess, {
      id: ancestor.id,
      title: ancestor.title,
      parentId: ancestor.parent_id,
      inheritSpaceAccess: ancestor.inherit_space_access,
    } as typeof row.p);
    if (access !== "none") ancestors.push({ id: ancestor.id, title: ancestor.title });
  }

  const [draft] = await db
    .select({ pageId: pageDrafts.pageId })
    .from(pageDrafts)
    .where(and(eq(pageDrafts.pageId, row.p.id), eq(pageDrafts.userId, ctx.userId)));

  const refs = ticketRefsFromJson(row.contentJson ?? {});
  let related: RelatedTicket[] = [];
  if (refs.length) {
    const rows = await db
      .select({
        projectKey: projects.key,
        number: tickets.number,
        title: tickets.title,
        statusKey: ST.key,
        statusName: ST.name,
        category: ST.category,
      })
      .from(tickets)
      .innerJoin(projects, eq(projects.id, tickets.projectId))
      .innerJoin(ST, eq(ST.id, tickets.statusId))
      .where(
        and(
          eq(projects.workspaceId, workspaceId),
          isNull(tickets.deletedAt),
          // Restricted projects stay invisible to unlisted members.
          ...(isOwnerIn(ctx, workspaceId) ? [] : [projectVisibleSql(tickets.projectId, ctx.userId)]),
          or(...refs.slice(0, 50).map((ref) => and(eq(projects.key, ref.projectKey), eq(tickets.number, ref.number)))),
        ),
      );
    related = rows.map((r) => ({
      key: `${r.projectKey}-${r.number}`,
      projectKey: r.projectKey,
      number: r.number,
      title: r.title,
      status: r.statusKey,
      statusName: r.statusName,
      category: r.category,
    }));
  }

  return {
    id: row.p.id,
    title: row.p.title,
    contentJson: row.contentJson,
    contentText: row.p.contentText,
    versionNumber: row.versionNumber,
    currentVersionId: row.p.currentVersionId,
    editor: row.authorId ? { id: row.authorId, name: row.authorName ?? "", avatarUrl: avatarSrc(row.authorId, row.authorAvatarKey) } : null,
    updatedAt: row.p.updatedAt.toISOString(),
    archived: row.p.archivedAt !== null,
    owner: row.p.ownerId ? { id: row.p.ownerId, name: row.ownerName ?? "" } : null,
    verifiedBy: row.p.verifiedById ? { id: row.p.verifiedById, name: row.verifierName ?? "" } : null,
    verifiedAt: row.p.verifiedAt?.toISOString() ?? null,
    reviewDueOn: row.p.reviewDueOn ?? null,
    verificationState: verificationStateFor({
      verifiedAt: row.p.verifiedAt,
      reviewDueOn: row.p.reviewDueOn,
      updatedAt: row.p.updatedAt,
    }),
    canEdit: can(ctx, "page:edit", resource),
    hasDraft: Boolean(draft),
    ancestors,
    ticketRefs: refs,
    tickets: related,
    inheritSpaceAccess: row.p.inheritSpaceAccess,
    pagePermissions: pagePermissionsList,
    viewCount,
    reactions,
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
      excerpt: sql<string | null>`left(${pages.contentText}, 140)`,
      editorId: users.id,
      editorName: users.name,
      editorAvatarKey: users.avatarKey,
      updatedAt: pages.updatedAt,
      defaultAccess: spaces.defaultAccess,
      memberAccess: spaceMembers.access,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      grantAccess: pagePermissions.access,
    })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)))
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .leftJoin(users, eq(users.id, pageVersions.authorId))
    .where(and(eq(spaces.workspaceId, workspaceId), isNull(spaces.archivedAt), isNull(pages.deletedAt), sql`${pages.archivedAt} is null`))
    .orderBy(desc(pages.updatedAt))
    .limit(limit);
  return rows
    .filter(
      (row) =>
        pageAccessOf(ctx, workspaceId, {
          space: { defaultAccess: row.defaultAccess },
          memberAccess: row.memberAccess,
          inheritSpaceAccess: row.inheritSpaceAccess,
          grantAccess: row.grantAccess,
        }) !== "none",
    )
    .map((row) => ({
      id: row.id,
      spaceId: row.spaceId,
      spaceKey: row.spaceKey,
      spaceName: row.spaceName,
      title: row.title,
      excerpt: row.excerpt,
      editorId: row.editorId ?? null,
      editorName: row.editorName ?? null,
      editorAvatarUrl: row.editorId ? avatarSrc(row.editorId, row.editorAvatarKey) : null,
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
      defaultAccess: spaces.defaultAccess,
      memberAccess: spaceMembers.access,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      grantAccess: pagePermissions.access,
    })
    .from(pageDrafts)
    .innerJoin(pages, eq(pages.id, pageDrafts.pageId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)))
    .where(and(eq(pageDrafts.userId, ctx.userId), eq(spaces.workspaceId, workspaceId), isNull(pages.deletedAt), isNull(spaces.archivedAt)))
    .orderBy(desc(pageDrafts.updatedAt));
  // A draft on a page the author can no longer open must not show its current title.
  const open = rows.filter(
    (row) =>
      pageAccessOf(ctx, workspaceId, {
        space: { defaultAccess: row.defaultAccess },
        memberAccess: row.memberAccess,
        inheritSpaceAccess: row.inheritSpaceAccess,
        grantAccess: row.grantAccess,
      }) !== "none",
  );
  return open.map((row) => ({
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

export async function ticketBacklinks(ctx: Ctx, workspaceId: string, ticketId: string): Promise<PageBacklinkView[]> {
  const [ticket] = await db
    .select({ id: tickets.id, projectId: tickets.projectId })
    .from(tickets)
    .innerJoin(projects, eq(tickets.projectId, projects.id))
    .where(and(eq(tickets.id, ticketId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  if (!ticket) throw new NotFoundError("Ticket not found");
  assertCan(ctx, "ticket:view", { workspaceId, projectId: ticket.projectId });
  const rows = await db
    .select({
      pageId: pages.id,
      title: pages.title,
      spaceKey: spaces.key,
      defaultAccess: spaces.defaultAccess,
      memberAccess: spaceMembers.access,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      grantAccess: pagePermissions.access,
    })
    .from(pageTicketRefs)
    .innerJoin(pages, eq(pageTicketRefs.pageId, pages.id))
    .innerJoin(spaces, eq(pages.spaceId, spaces.id))
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)))
    .where(and(eq(pageTicketRefs.ticketId, ticketId), isNull(pages.deletedAt), isNull(pages.archivedAt)));
  return rows
    .filter(
      (row) =>
        pageAccessOf(ctx, workspaceId, {
          space: { defaultAccess: row.defaultAccess },
          memberAccess: row.memberAccess,
          inheritSpaceAccess: row.inheritSpaceAccess,
          grantAccess: row.grantAccess,
        }) !== "none",
    )
    .map((row) => ({ pageId: row.pageId, spaceKey: row.spaceKey, title: row.title }));
}
