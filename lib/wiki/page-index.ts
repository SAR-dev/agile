import { and, asc, desc, eq, ilike, isNull, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { accessColumns, accessJoins, canRead } from "./page-visibility";
import { loadSpace, spaceResource } from "./shared";

/**
 * The all-pages index of a space (and of the whole wiki): one query, the same
 * page ACL as everywhere else, then search, sort and pagination.
 *
 * The ACL runs in code (pageAccessOf), so the query is bounded like the ticket
 * lists; a space larger than that is served by the tree, not by this index.
 */

export const PAGE_INDEX_SIZE = 20;
const MAX_SCAN = 1000;

export type PageIndexSort = "updated" | "title" | "tree";

export type PageIndexInput = { q?: string; sort?: PageIndexSort; page?: number };

export type PageIndexRow = {
  id: string;
  title: string;
  spaceKey: string;
  parentId: string | null;
  updatedAt: string;
  archived: boolean;
  restricted: boolean;
};

export type PageIndexResult = {
  rows: PageIndexRow[];
  /** Readable pages matching the filters (bounded by MAX_SCAN). */
  total: number;
  page: number;
  pageCount: number;
  q: string;
  sort: PageIndexSort;
  /** True when the scan cap was reached, so the list and total are incomplete. */
  truncated: boolean;
};

function parseInput(input: PageIndexInput): { q: string; sort: PageIndexSort; page: number } {
  const q = (input.q ?? "").trim().slice(0, 100);
  const sort: PageIndexSort = input.sort === "title" || input.sort === "tree" ? input.sort : "updated";
  const page = Math.max(1, Math.floor(input.page ?? 1));
  return { q, sort, page };
}

async function indexPages(ctx: Ctx, workspaceId: string, spaceId: string | null, input: PageIndexInput): Promise<PageIndexResult> {
  const { q, sort, page } = parseInput(input);
  const term = q ? likePattern(q) : undefined;
  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);

  const rows = await db
    .select({ ...accessColumns, spaceKey: spaces.key, parentId: pages.parentId, updatedAt: pages.updatedAt })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(
      and(
        eq(spaces.workspaceId, workspaceId),
        spaceId ? eq(spaces.id, spaceId) : undefined,
        isNull(pages.deletedAt),
        term ? or(ilike(pages.title, term), ilike(pages.contentText, term)) : undefined,
      ),
    )
    .orderBy(...orderBy(sort))
    .limit(MAX_SCAN);

  const visible = rows.filter((row) => canRead(ctx, workspaceId, row));
  const ordered = sort === "tree" ? outlineOrder(visible) : visible;
  const pageCount = Math.max(1, Math.ceil(ordered.length / PAGE_INDEX_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_INDEX_SIZE;
  return {
    rows: ordered.slice(start, start + PAGE_INDEX_SIZE).map((row) => ({
      id: row.id,
      title: row.title,
      spaceKey: row.spaceKey,
      parentId: row.parentId,
      updatedAt: row.updatedAt.toISOString(),
      archived: row.archivedAt !== null,
      restricted: !row.inheritSpaceAccess,
    })),
    total: visible.length,
    page: current,
    pageCount,
    q,
    sort,
    /** The scan hit its cap: the list and the total are incomplete. */
    truncated: rows.length >= MAX_SCAN,
  };
}

function orderBy(sort: PageIndexSort): SQL[] {
  if (sort === "title") return [asc(pages.title), asc(pages.id)];
  // Tree order is a real outline: the rows are re-ordered in JS after the ACL (see outlineOrder).
  if (sort === "tree") return [sql`${pages.parentId} asc nulls first`, asc(pages.rank)];
  return [desc(pages.updatedAt), desc(pages.id)];
}

/** Pre-order walk of the loaded rows: each page directly after its parent. */
function outlineOrder<T extends { id: string; parentId: string | null }>(rows: T[]): T[] {
  const ids = new Set(rows.map((row) => row.id));
  const byParent = new Map<string | null, T[]>();
  for (const row of rows) {
    const parent = row.parentId && ids.has(row.parentId) ? row.parentId : null;
    const list = byParent.get(parent);
    if (list) list.push(row);
    else byParent.set(parent, [row]);
  }
  const out: T[] = [];
  const walk = (parent: string | null) => {
    for (const row of byParent.get(parent) ?? []) {
      out.push(row);
      walk(row.id);
    }
  };
  walk(null);
  return out;
}

/** Escape LIKE wildcards so a title search for "100%" or "a_b" matches literally. */
function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/** All pages of one space the caller can read. */
export async function indexSpacePages(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  input: PageIndexInput = {},
): Promise<PageIndexResult> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  return indexPages(ctx, workspaceId, space.id, input);
}

/** All pages of the workspace the caller can read (the wiki-wide directory). */
export async function indexWorkspacePages(ctx: Ctx, workspaceId: string, input: PageIndexInput = {}): Promise<PageIndexResult> {
  if (!ctx.memberships.has(workspaceId)) throw new NotFoundError("Not found");
  return indexPages(ctx, workspaceId, null, input);
}
