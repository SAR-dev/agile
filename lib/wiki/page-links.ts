import { and, desc, eq, ilike, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { pageBacklinks, pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, type SpaceAccess } from "@/lib/permissions/can";
import { PAGE_LINK_ID, pageLinkIdsFromJson } from "./content";
import { loadSpace, pageAccessOf, spaceResource } from "./shared";

/**
 * Page links: stored as a `pageLink` node holding only a target id. Titles and
 * access are resolved here, in one batched workspace-scoped query per document,
 * and backlinks are derived from the same ids whenever a version is created.
 */

/** What one stored id resolves to for the current viewer. A title exists only in the `ok` state. */
export type PageLinkTarget =
  | { pageId: string; state: "ok"; title: string; spaceKey: string; archived: boolean }
  | { pageId: string; state: "restricted" | "deleted" | "missing" };

/** Bound on ids resolved per document; the validator already bounds the document size. */
const MAX_LINK_IDS = 1000;

type AccessRow = {
  id: string;
  title: string;
  archivedAt: Date | null;
  deletedAt: Date | null;
  inheritSpaceAccess: boolean;
  grantAccess: SpaceAccess | null;
  spaceDefaultAccess: SpaceAccess;
  memberAccess: SpaceAccess | null;
};

/** The columns every page-link query needs to apply the same page ACL as the rest of the wiki. */
const accessColumns = {
  id: pages.id,
  title: pages.title,
  archivedAt: pages.archivedAt,
  deletedAt: pages.deletedAt,
  inheritSpaceAccess: pages.inheritSpaceAccess,
  grantAccess: pagePermissions.access,
  spaceDefaultAccess: spaces.defaultAccess,
  memberAccess: spaceMembers.access,
};

function accessJoins(ctx: Ctx) {
  return {
    spaceMembersJoin: and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)),
    pagePermissionsJoin: and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)),
  };
}

/** The page ACL, applied to an already-loaded row (no query per row). */
function canRead(ctx: Ctx, workspaceId: string, row: AccessRow): boolean {
  return (
    pageAccessOf(ctx, workspaceId, {
      space: { defaultAccess: row.spaceDefaultAccess },
      memberAccess: row.memberAccess,
      inheritSpaceAccess: row.inheritSpaceAccess,
      grantAccess: row.grantAccess,
    }) !== "none"
  );
}

/**
 * Resolve every target id of one document in a single workspace-scoped query.
 * A restricted page comes back as `restricted` without its title, a
 * soft-deleted page as `deleted`, and an id from another workspace (or a
 * nonexistent one) as `missing` - the id is never trusted on its own.
 */
export async function resolvePageLinks(ctx: Ctx, workspaceId: string, ids: readonly string[]): Promise<Map<string, PageLinkTarget>> {
  const wanted = [...new Set(ids.filter((id) => PAGE_LINK_ID.test(id)))].slice(0, MAX_LINK_IDS);
  const resolved = new Map<string, PageLinkTarget>();
  // Same rule as assertCan: a workspace the caller is not in does not exist.
  if (!ctx.memberships.has(workspaceId)) throw new NotFoundError("Not found");
  if (wanted.length === 0) return resolved;

  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const rows = await db
    .select({ ...accessColumns, spaceKey: spaces.key })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(and(eq(spaces.workspaceId, workspaceId), inArray(pages.id, wanted)));

  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const pageId of wanted) {
    const row = byId.get(pageId);
    if (!row) {
      resolved.set(pageId, { pageId, state: "missing" });
      continue;
    }
    if (row.deletedAt) {
      resolved.set(pageId, { pageId, state: "deleted" });
      continue;
    }
    if (!canRead(ctx, workspaceId, row)) {
      resolved.set(pageId, { pageId, state: "restricted" });
      continue;
    }
    resolved.set(pageId, { pageId, state: "ok", title: row.title, spaceKey: row.spaceKey, archived: row.archivedAt !== null });
  }
  return resolved;
}

export type LinkablePage = { id: string; title: string; spaceKey: string };

/** Rows considered before the ACL filter, and results returned after it. */
// The ACL runs after the query, so the scan window must be wide enough that
// restricted pages cannot crowd every readable match out of the first rows.
const SEARCH_SCAN_LIMIT = 200;
const SEARCH_RESULT_LIMIT = 20;

/** Escape LIKE wildcards so a title search for "100%" or "a_b" matches literally. */
function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Pages the caller may link to: live, non-archived pages of the workspace whose
 * title matches, filtered through the page ACL. One query; the ACL runs on the
 * rows afterwards. Returns id, title and space key only.
 */
export async function searchPagesForLink(ctx: Ctx, workspaceId: string, query: string): Promise<LinkablePage[]> {
  if (!ctx.memberships.has(workspaceId)) throw new NotFoundError("Not found");
  const term = query.trim().slice(0, 100);
  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const rows = await db
    .select({ ...accessColumns, spaceKey: spaces.key })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(
      and(
        eq(spaces.workspaceId, workspaceId),
        isNull(pages.deletedAt),
        isNull(pages.archivedAt),
        term ? ilike(pages.title, likePattern(term)) : undefined,
      ),
    )
    .orderBy(desc(pages.updatedAt))
    .limit(SEARCH_SCAN_LIMIT);
  return rows
    .filter((row) => canRead(ctx, workspaceId, row))
    .slice(0, SEARCH_RESULT_LIMIT)
    .map((row) => ({ id: row.id, title: row.title, spaceKey: row.spaceKey }));
}

export type PageBacklink = { id: string; title: string; spaceKey: string };

/** Pages linking to this one, newest source first, ACL-filtered; archived and deleted sources are hidden. */
export async function listPageBacklinks(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<PageBacklink[]> {
  // Same authorization as reading the page itself.
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });

  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  // The target must be a live page of this space that the caller may read, so a
  // restricted page (or one from another space) never reveals who links to it.
  const [target] = await db
    .select({ ...accessColumns })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(and(eq(pages.id, pageId), eq(pages.spaceId, space.id), eq(spaces.workspaceId, workspaceId)))
    .limit(1);
  if (!target || target.deletedAt || !canRead(ctx, workspaceId, target)) return [];

  const rows = await db
    .select({ ...accessColumns, spaceKey: spaces.key, createdAt: pageBacklinks.createdAt })
    .from(pageBacklinks)
    .innerJoin(pages, eq(pages.id, pageBacklinks.sourcePageId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(and(eq(pageBacklinks.targetPageId, pageId), eq(spaces.workspaceId, workspaceId)))
    .orderBy(desc(pageBacklinks.createdAt));
  return rows
    .filter((row) => !row.deletedAt && !row.archivedAt && canRead(ctx, workspaceId, row))
    .map((row) => ({ id: row.id, title: row.title, spaceKey: row.spaceKey }));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Replace the backlinks of one source page from its committed content. Runs
 * inside the transaction that created the version, so history and the
 * backlink index cannot disagree. Targets are re-checked against this
 * workspace: an id from elsewhere inserts nothing.
 */
export async function syncPageBacklinks(tx: Tx, workspaceId: string, sourcePageId: string, contentJson: unknown): Promise<void> {
  await tx.delete(pageBacklinks).where(eq(pageBacklinks.sourcePageId, sourcePageId));
  const ids = pageLinkIdsFromJson(contentJson).filter((id) => id !== sourcePageId);
  if (ids.length === 0) return;
  const rows = await tx
    .select({ id: pages.id })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .where(and(eq(spaces.workspaceId, workspaceId), inArray(pages.id, ids)));
  if (rows.length === 0) return;
  await tx
    .insert(pageBacklinks)
    .values(rows.map((row) => ({ sourcePageId, targetPageId: row.id })))
    .onConflictDoNothing();
}
