import { and, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pagePermissions, pages, pageTicketRefs, pageVersions } from "@/db/schema/wiki";
import { statuses } from "@/db/schema/workspaces";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { assertCan, type Ctx, effectiveProjectRole } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { textFromJson, ticketRefsFromJson } from "./content";
import { publish } from "./drafts";
import { syncPageBacklinks } from "./page-links";
import type { CreatePageInput, MovePageInput } from "./schemas";
import { loadSpace, pageAccessOf, pageInSpace, pageWithSpace, spaceByKey, spaceResource } from "./shared";
import type { PageNavNode, PageNavTree, PageNode } from "./types";
import { verificationStateFor } from "./verification-state";

const PageOwner = alias(users, "page_owner");

export async function listTree(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<PageNode[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  const rows = await db
    .select({
      id: pages.id,
      parentId: pages.parentId,
      title: pages.title,
      rank: pages.rank,
      excerpt: sql<string | null>`left(${pages.contentText}, 140)`,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      grantAccess: pagePermissions.access,
      versionNumber: pageVersions.versionNumber,
      editorId: pageVersions.authorId,
      editorName: users.name,
      editorAvatarKey: users.avatarKey,
      ownerName: PageOwner.name,
      verifiedAt: pages.verifiedAt,
      reviewDueOn: pages.reviewDueOn,
      updatedAt: pages.updatedAt,
      archived: sql<boolean>`${pages.archivedAt} is not null`,
    })
    .from(pages)
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .leftJoin(users, eq(users.id, pageVersions.authorId))
    .leftJoin(PageOwner, eq(PageOwner.id, pages.ownerId))
    .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)))
    .where(and(eq(pages.spaceId, space.id), isNull(pages.deletedAt)))
    .orderBy(sql`${pages.parentId} ASC NULLS FIRST, ${pages.rank} ASC`);
  return rows
    .filter(
      (row) =>
        pageAccessOf(ctx, workspaceId, {
          space,
          memberAccess,
          inheritSpaceAccess: row.inheritSpaceAccess,
          grantAccess: row.grantAccess,
        }) !== "none",
    )
    .map((row) => ({
      id: row.id,
      parentId: row.parentId,
      title: row.title,
      rank: row.rank,
      versionNumber: row.versionNumber,
      excerpt: row.excerpt,
      editor: row.editorId
        ? { id: row.editorId, name: row.editorName ?? "", avatarUrl: avatarSrc(row.editorId, row.editorAvatarKey) }
        : null,
      updatedAt: row.updatedAt.toISOString(),
      archived: row.archived,
      verificationState: verificationStateFor({ verifiedAt: row.verifiedAt, reviewDueOn: row.reviewDueOn, updatedAt: row.updatedAt }),
      ownerName: row.ownerName ?? null,
    }));
}

/** Above this many pages the nav tree loads two levels and fetches deeper children on expand. */
export const TREE_NAV_LAZY_THRESHOLD = 300;

type NavSpace = Awaited<ReturnType<typeof loadSpace>>["s"];

const hasChildrenSql = sql<boolean>`exists (select 1 from ${pages} child_page where child_page.parent_id = ${pages.id} and child_page.deleted_at is null)`;

/**
 * One slim select over `pages` shared by the nav-tree queries. `where` narrows the rows;
 * the same page ACL as `listTree` runs afterwards, so a restricted title never leaves the server.
 */
async function selectNavNodes(
  ctx: Ctx,
  workspaceId: string,
  space: NavSpace,
  memberAccess: Awaited<ReturnType<typeof loadSpace>>["memberAccess"],
  where: SQL | undefined,
  limit?: number,
): Promise<{ nodes: PageNavNode[]; total: number }> {
  const query = db
    .select({
      id: pages.id,
      parentId: pages.parentId,
      title: pages.title,
      rank: pages.rank,
      archived: sql<boolean>`${pages.archivedAt} is not null`,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      grantAccess: pagePermissions.access,
      hasChildren: hasChildrenSql,
      total: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(pages)
    .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)))
    .where(and(eq(pages.spaceId, space.id), isNull(pages.deletedAt), where))
    .orderBy(sql`${pages.parentId} ASC NULLS FIRST, ${pages.rank} ASC`);
  const rows = await (limit ? query.limit(limit) : query);
  const nodes = rows
    .filter(
      (row) =>
        pageAccessOf(ctx, workspaceId, {
          space,
          memberAccess,
          inheritSpaceAccess: row.inheritSpaceAccess,
          grantAccess: row.grantAccess,
        }) !== "none",
    )
    .map((row) => ({
      id: row.id,
      parentId: row.parentId,
      title: row.title,
      rank: row.rank,
      archived: row.archived,
      restricted: !row.inheritSpaceAccess,
      hasChildren: row.hasChildren,
    }));
  return { nodes, total: rows[0]?.total ?? 0 };
}

/**
 * Slim tree for the shell sidebar: `id, parentId, title, rank, archived, restricted,
 * hasChildren`, filtered by the same page ACL as `listTree` (stays for pages that need rich
 * fields). A space with up to `TREE_NAV_LAZY_THRESHOLD` pages comes back whole in one query;
 * a larger one comes back as its first two levels (`lazy: true`) and the client fetches the
 * rest through `listTreeNavChildren` / `listTreeNavBranch`.
 */
export async function listTreeNav(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<PageNavTree> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  // The window `count(*)` tells a small space from a large one without a second round trip.
  const whole = await selectNavNodes(ctx, workspaceId, space, memberAccess, undefined, TREE_NAV_LAZY_THRESHOLD + 1);
  if (whole.total <= TREE_NAV_LAZY_THRESHOLD) {
    const parents = new Set(whole.nodes.map((node) => node.parentId).filter((id): id is string => id !== null));
    return { nodes: whole.nodes.map((node) => ({ ...node, hasChildren: parents.has(node.id) })), lazy: false };
  }
  const topTwo = await selectNavNodes(
    ctx,
    workspaceId,
    space,
    memberAccess,
    sql`(${pages.parentId} is null or ${pages.parentId} in (select root_page.id from ${pages} root_page where root_page.space_id = ${space.id} and root_page.parent_id is null and root_page.deleted_at is null))`,
  );
  return { nodes: topTwo.nodes, lazy: true };
}

/**
 * Pages a page can be moved under: every visible, non-archived page of the space, ACL-filtered.
 * Fetched when the Move dialog opens, so the view and edit routes no longer load the whole tree.
 */
export async function listMoveTargets(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  excludeId: string,
): Promise<{ id: string; title: string }[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:edit", { workspaceId, space: spaceResource(space, memberAccess) });
  const { nodes } = await selectNavNodes(ctx, workspaceId, space, memberAccess, undefined);
  return nodes.filter((node) => node.id !== excludeId && !node.archived).map((node) => ({ id: node.id, title: node.title }));
}

/** Children of one page for a lazy tree; ACL-filtered like `listTreeNav`. */
export async function listTreeNavChildren(ctx: Ctx, workspaceId: string, spaceKey: string, parentId: string): Promise<PageNavNode[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  // Rejects an id from another space or workspace before any children are read.
  const parent = await pageInSpace(space.id, parentId);
  return (await selectNavNodes(ctx, workspaceId, space, memberAccess, eq(pages.parentId, parent.id))).nodes;
}

/**
 * Everything a lazy tree needs to show one page in context: the children of each ancestor and
 * of the page itself. Deeper than the first two levels this is what makes the current page
 * reachable without loading the whole space.
 */
export async function listTreeNavBranch(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<PageNavNode[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  const page = await pageInSpace(space.id, pageId);
  const chain = await db.execute<{ id: string }>(sql`
    WITH RECURSIVE chain AS (
      SELECT id, parent_id FROM ${pages} WHERE id = ${page.id}
      UNION ALL
      SELECT p.id, p.parent_id FROM ${pages} p JOIN chain c ON p.id = c.parent_id
    )
    SELECT id FROM chain
  `);
  const ids = chain.rows.map((row) => row.id);
  if (ids.length === 0) return [];
  return (await selectNavNodes(ctx, workspaceId, space, memberAccess, inArray(pages.parentId, ids))).nodes;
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
    // Nesting under a page requires being able to open that page; without
    // this check users could create/probe inside restricted trees.
    parentId = (await pageWithSpace(ctx, workspaceId, spaceKey, input.parentId, "page:view")).id;
  }
  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${space.id}))`);
    const siblings = await tx
      .select({ rank: pages.rank })
      .from(pages)
      // Deleted siblings keep their rank, so they count too.
      .where(and(eq(pages.spaceId, space.id), parentId === null ? isNull(pages.parentId) : eq(pages.parentId, parentId)));
    const lastRank =
      siblings
        .map((sibling) => sibling.rank ?? "")
        .sort()
        .at(-1) || null;
    const [inserted] = await tx
      .insert(pages)
      .values({
        spaceId: space.id,
        parentId,
        title: input.title,
        rank: rankBetween(lastRank, null),
        createdBy: ctx.userId,
        ownerId: ctx.userId,
      })
      .returning({ id: pages.id });
    return inserted;
  });
  if (!row) throw new ValidationError("Page could not be created");
  return { id: row.id, title: input.title };
}

export async function renamePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, title: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.update(pages).set({ title, updatedAt: now() }).where(eq(pages.id, page.id));
}

/** True when `pageId` is an ancestor of `candidateId` (i.e. moving candidate under pageId would create a cycle). */
async function isAncestorOf(
  pageId: string,
  candidateId: string,
  executor: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db,
): Promise<boolean> {
  const rows = await executor
    .select({ hit: sql<number>`1` })
    .from(pages)
    .where(
      sql`EXISTS (
        WITH RECURSIVE ancestors AS (
          SELECT id, parent_id, 0 AS depth FROM ${pages} WHERE id = ${candidateId}
          UNION
          SELECT p.id, p.parent_id, a.depth + 1 FROM ${pages} p JOIN ancestors a ON p.id = a.parent_id WHERE a.depth < 20
        )
        SELECT 1 FROM ancestors WHERE id = ${pageId}
      )`,
    )
    .limit(1);
  return rows.length > 0;
}

export async function movePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, input: MovePageInput): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");

  let newParentId: string | null = null;
  if (input.parentId) {
    if (input.parentId === page.id) throw new ValidationError("A page cannot be its own parent");
    const parent = await pageWithSpace(ctx, workspaceId, spaceKey, input.parentId, "page:view");
    newParentId = parent.id;
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${page.spaceId}))`);
    // Cycle check inside the lock: outside it, two concurrent moves can
    // both pass and create a cycle once serialized.
    if (newParentId && (await isAncestorOf(page.id, newParentId, tx)))
      throw new ValidationError("Cannot move a page under its own subpage");
    const siblingRows = await tx
      .select({ id: pages.id, rank: pages.rank, deletedAt: pages.deletedAt })
      .from(pages)
      .where(and(eq(pages.spaceId, page.spaceId), newParentId === null ? isNull(pages.parentId) : eq(pages.parentId, newParentId)));
    // Deleted siblings keep their rank: never reuse it, but never target one.
    const siblings = siblingRows.filter((row) => row.id !== page.id).sort((a, b) => ((a.rank ?? "") < (b.rank ?? "") ? -1 : 1));
    let beforeRank: string | null = null;
    let afterRank: string | null = null;
    if (input.beforeId) {
      const index = siblings.findIndex((row) => row.id === input.beforeId && !row.deletedAt);
      if (index === -1) throw new ValidationError("Move target not found in this space");
      beforeRank = siblings.slice(0, index).at(-1)?.rank ?? null;
      afterRank = siblings[index].rank ?? null;
    } else {
      beforeRank = siblings.at(-1)?.rank ?? null;
    }
    await tx
      .update(pages)
      .set({ parentId: newParentId, rank: rankBetween(beforeRank, afterRank), updatedAt: now() })
      .where(eq(pages.id, page.id));
  });
}

export async function archivePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.update(pages).set({ archivedAt: now(), updatedAt: now() }).where(eq(pages.id, page.id));
}

export async function restorePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.update(pages).set({ archivedAt: null, updatedAt: now() }).where(eq(pages.id, page.id));
}

/**
 * Duplicate a single page (C6; subtrees come later): the copy sits right after
 * the source among its siblings, starts at the source's published content as
 * version 1, and keeps the source's restriction posture (inherit flag, grants
 * and ticket refs). Children, drafts, comments and reactions are not copied.
 * Requires edit access to the source so a view-only grant cannot launder a
 * restricted page into a space-visible copy.
 */
export async function duplicatePage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
): Promise<{ id: string; title: string }> {
  const source = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  const suffix = " (copy)";
  const title = `${source.title.slice(0, 255 - suffix.length)}${suffix}`;

  const created = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${source.spaceId}))`);
    const siblingRows = await tx
      .select({ id: pages.id, rank: pages.rank })
      .from(pages)
      .where(
        and(eq(pages.spaceId, source.spaceId), source.parentId === null ? isNull(pages.parentId) : eq(pages.parentId, source.parentId)),
      );
    // The next rank strictly above the source, deleted siblings included.
    const next = siblingRows
      .map((row) => row.rank ?? "")
      .filter((rank) => rank > (source.rank ?? ""))
      .sort()[0];
    const rank = rankBetween(source.rank, next ?? null);

    const [inserted] = await tx
      .insert(pages)
      .values({
        spaceId: source.spaceId,
        parentId: source.parentId,
        title,
        rank,
        inheritSpaceAccess: source.inheritSpaceAccess,
        createdBy: ctx.userId,
        ownerId: source.ownerId ?? ctx.userId,
      })
      .returning({ id: pages.id });
    if (!inserted) throw new ValidationError("Page could not be duplicated");

    if (source.currentVersionId) {
      const [current] = await tx
        .select({ contentJson: pageVersions.contentJson })
        .from(pageVersions)
        .where(eq(pageVersions.id, source.currentVersionId))
        .limit(1);
      if (current) {
        const [version] = await tx
          .insert(pageVersions)
          .values({ pageId: inserted.id, versionNumber: 1, title, contentJson: current.contentJson, authorId: ctx.userId, message: null })
          .returning({ id: pageVersions.id });
        if (version) {
          await tx
            .update(pages)
            .set({ currentVersionId: version.id, contentText: textFromJson(current.contentJson) })
            .where(eq(pages.id, inserted.id));
          await syncPageBacklinks(tx, workspaceId, inserted.id, current.contentJson);
        }
      }
    }

    if (!source.inheritSpaceAccess) {
      const grants = await tx
        .select({ userId: pagePermissions.userId, access: pagePermissions.access })
        .from(pagePermissions)
        .where(eq(pagePermissions.pageId, source.id));
      if (grants.length > 0) {
        await tx
          .insert(pagePermissions)
          .values(grants.map((grant) => ({ pageId: inserted.id, userId: grant.userId, access: grant.access })));
      }
    }

    const refs = await tx.select({ ticketId: pageTicketRefs.ticketId }).from(pageTicketRefs).where(eq(pageTicketRefs.pageId, source.id));
    if (refs.length > 0) {
      await tx.insert(pageTicketRefs).values(refs.map((ref) => ({ pageId: inserted.id, ticketId: ref.ticketId })));
    }

    return inserted;
  });
  return { id: created.id, title };
}

/**
 * Links an ticket to a page from the reading view: appends an ticket chip to the
 * current content and publishes it as a new version (the same publish pipeline,
 * so refs and backlinks are synced). The ticket is re-read workspace-scoped here;
 * the key from the browser is never trusted for title or status.
 */
export async function linkTicketToPage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  ticketKey: string,
): Promise<{ versionNumber: number }> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  const match = /^([A-Za-z][A-Za-z0-9]{0,9})-(\d{1,9})$/.exec(ticketKey.trim());
  if (!match?.[1] || !match[2]) throw new ValidationError("Invalid ticket key", { ticketKey: "invalid" });
  const projectKey = match[1].toUpperCase();
  const number = Number(match[2]);

  const [ticket] = await db
    .select({ title: tickets.title, category: statuses.category, projectId: tickets.projectId })
    .from(tickets)
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .innerJoin(statuses, eq(statuses.id, tickets.statusId))
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.key, projectKey), eq(tickets.number, number), isNull(tickets.deletedAt)))
    .limit(1);
  // Same error for a hidden and a missing ticket, so keys cannot be probed.
  if (!ticket || effectiveProjectRole(ctx, { workspaceId, projectId: ticket.projectId }) === null) {
    throw new NotFoundError("Ticket not found");
  }

  const [current] = page.currentVersionId
    ? await db
        .select({ contentJson: pageVersions.contentJson, versionNumber: pageVersions.versionNumber })
        .from(pageVersions)
        .where(eq(pageVersions.id, page.currentVersionId))
        .limit(1)
    : [];
  const content = (current?.contentJson ?? { type: "doc", content: [{ type: "paragraph" }] }) as {
    type?: string;
    content?: Record<string, unknown>[];
  };
  // Already referenced: no new version for a no-op.
  if (ticketRefsFromJson(content).some((ref) => ref.projectKey === projectKey && ref.number === number)) {
    return { versionNumber: current?.versionNumber ?? 0 };
  }

  const status = ticket.category === "done" ? "done" : ticket.category === "doing" ? "in_progress" : "todo";
  const chip = { type: "ticket", attrs: { projectKey, number, title: ticket.title, status } };
  const contentJson = { ...content, content: [...(content.content ?? []), { type: "paragraph", content: [chip] }] };
  const result = await publish(ctx, workspaceId, spaceKey, pageId, {
    title: page.title,
    contentJson,
    message: `Linked ${projectKey}-${number}`,
    baseVersionId: page.currentVersionId,
  });
  return { versionNumber: result.versionNumber };
}
