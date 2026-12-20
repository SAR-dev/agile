import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { pageLabels, pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { MAX_PAGE_LABELS } from "./label-format";
import { accessColumns, accessJoins, canRead } from "./page-visibility";
import { loadSpace, pageWithSpace, spaceResource } from "./shared";

/**
 * Page labels (Phase 3). Every read goes through the space and page ACL and
 * every query is scoped by workspace via `spaces.workspace_id`; the label text
 * is the only thing stored, so nothing here can leak a restricted page title.
 */

export type SpaceLabel = { label: string; count: number };
export type LabeledPage = { id: string; title: string; updatedAt: string };

/** Labels on one page, alphabetical. Needs view access to the page. */
export async function listPageLabels(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<string[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  return labelsOf(page.id);
}

async function labelsOf(pageId: string): Promise<string[]> {
  const rows = await db
    .select({ label: pageLabels.label })
    .from(pageLabels)
    .where(eq(pageLabels.pageId, pageId))
    .orderBy(asc(pageLabels.label));
  return rows.map((row) => row.label);
}

/**
 * Add a label (idempotent: adding an existing label changes nothing). The page
 * row is locked while the count is checked, so concurrent adds cannot push a
 * page past the limit. The label is already normalized by the Zod boundary.
 */
export async function addPageLabel(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, label: string): Promise<string[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.transaction(async (tx) => {
    await tx.select({ id: pages.id }).from(pages).where(eq(pages.id, page.id)).for("update");
    const existing = await tx.select({ label: pageLabels.label }).from(pageLabels).where(eq(pageLabels.pageId, page.id));
    if (existing.some((row) => row.label === label)) return;
    if (existing.length >= MAX_PAGE_LABELS) {
      throw new ValidationError({ key: "wikiLabelLimit", values: { max: MAX_PAGE_LABELS } }, { label: "limit" });
    }
    await tx.insert(pageLabels).values({ pageId: page.id, label }).onConflictDoNothing();
  });
  return labelsOf(page.id);
}

/** Remove a label (idempotent). Needs edit access to the page. */
export async function removePageLabel(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, label: string): Promise<string[]> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.delete(pageLabels).where(and(eq(pageLabels.pageId, page.id), eq(pageLabels.label, label)));
  return labelsOf(page.id);
}

/**
 * Rename a label on every page of one space (label management from the browse
 * view). Space admins only: it rewrites other people's pages. A page that
 * already carries the new label just loses the old one.
 */
export async function renamePageLabel(ctx: Ctx, workspaceId: string, spaceKey: string, from: string, to: string): Promise<void> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "space:access", { workspaceId, space: spaceResource(space, memberAccess) });
  if (from === to) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      insert into ${pageLabels} (page_id, label)
      select pl.page_id, ${to} from ${pageLabels} pl join ${pages} p on p.id = pl.page_id
      where p.space_id = ${space.id} and pl.label = ${from}
      on conflict do nothing
    `);
    await tx.execute(sql`
      delete from ${pageLabels} using ${pages}
      where ${pages.id} = ${pageLabels.pageId} and ${pages.spaceId} = ${space.id} and ${pageLabels.label} = ${from}
    `);
  });
}

/** Delete a label from every page of one space (space admins). */
export async function deletePageLabel(ctx: Ctx, workspaceId: string, spaceKey: string, label: string): Promise<void> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "space:access", { workspaceId, space: spaceResource(space, memberAccess) });
  await db.execute(sql`
    delete from ${pageLabels} using ${pages}
    where ${pages.id} = ${pageLabels.pageId} and ${pages.spaceId} = ${space.id} and ${pageLabels.label} = ${label}
  `);
}

/**
 * Labels used in a space with how many pages carry each, counting only live,
 * non-archived pages the caller can read. One query; the page ACL runs on the
 * rows afterwards, so a label that only appears on restricted pages is not
 * listed at all.
 */
export async function listSpaceLabels(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<SpaceLabel[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const rows = await db
    .select({ ...accessColumns, label: pageLabels.label })
    .from(pageLabels)
    .innerJoin(pages, eq(pages.id, pageLabels.pageId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.id, space.id), isNull(pages.deletedAt), isNull(pages.archivedAt)));
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!canRead(ctx, workspaceId, row)) continue;
    counts.set(row.label, (counts.get(row.label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Pages in a space carrying a label (live, non-archived, readable by the caller), newest first. */
export async function listPagesByLabel(ctx: Ctx, workspaceId: string, spaceKey: string, label: string): Promise<LabeledPage[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const rows = await db
    .select({ ...accessColumns, updatedAt: pages.updatedAt })
    .from(pageLabels)
    .innerJoin(pages, eq(pages.id, pageLabels.pageId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(
      and(
        eq(spaces.workspaceId, workspaceId),
        eq(spaces.id, space.id),
        eq(pageLabels.label, label),
        isNull(pages.deletedAt),
        isNull(pages.archivedAt),
      ),
    )
    .orderBy(desc(pages.updatedAt), asc(pages.title));
  return rows
    .filter((row) => canRead(ctx, workspaceId, row))
    .map((row) => ({ id: row.id, title: row.title, updatedAt: row.updatedAt.toISOString() }));
}
