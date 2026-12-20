import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pages, pageVersions } from "@/db/schema/wiki";
import { one } from "@/lib/db/one";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import { textFromJson } from "./content";
import { syncPageBacklinks } from "./page-links";
import { loadSpace, pageWithSpace } from "./shared";
import type { PublishResult, VersionDetail, VersionView } from "./types";
import { notifyPageWatchers } from "./watch";

export const VERSIONS_PAGE_SIZE = 50;

export type VersionPage = { versions: VersionView[]; total: number; page: number; pageCount: number };

/** One page of a page's version history, newest first. */
export async function listVersions(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  options: { page?: number } = {},
): Promise<VersionPage> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(pageVersions).where(eq(pageVersions.pageId, page.id));
  const pageCount = Math.max(1, Math.ceil(total / VERSIONS_PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.floor(options.page ?? 1)), pageCount);
  const rows = await db
    .select({
      id: pageVersions.id,
      versionNumber: pageVersions.versionNumber,
      title: pageVersions.title,
      message: pageVersions.message,
      authorId: pageVersions.authorId,
      name: users.name,
      avatarKey: users.avatarKey,
      createdAt: pageVersions.createdAt,
    })
    .from(pageVersions)
    .innerJoin(users, eq(users.id, pageVersions.authorId))
    .where(eq(pageVersions.pageId, page.id))
    .orderBy(desc(pageVersions.versionNumber))
    .limit(VERSIONS_PAGE_SIZE)
    .offset((current - 1) * VERSIONS_PAGE_SIZE);
  return {
    versions: rows.map((row) => ({
      id: row.id,
      versionNumber: row.versionNumber,
      title: row.title,
      message: row.message,
      authorId: row.authorId,
      author: row.name,
      authorAvatarUrl: avatarSrc(row.authorId, row.avatarKey),
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page: current,
    pageCount,
  };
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
        avatarKey: users.avatarKey,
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
    authorAvatarUrl: avatarSrc(row.authorId, row.avatarKey),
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
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  const old = await one(
    db
      .select()
      .from(pageVersions)
      .where(and(eq(pageVersions.pageId, page.id), eq(pageVersions.versionNumber, versionNumber)))
      .limit(1),
  );
  if (!old) throw new NotFoundError("Version not found");

  // Same transactional allocation as publish (see lib/wiki/drafts.ts).
  const next = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${page.id}))`);
    const [maxRow] = await tx
      .select({ max: sql<number>`coalesce(max(${pageVersions.versionNumber}), 0)::int` })
      .from(pageVersions)
      .where(eq(pageVersions.pageId, page.id));
    const versionNumberNext = (maxRow?.max ?? 0) + 1;
    const [version] = await tx
      .insert(pageVersions)
      .values({
        pageId: page.id,
        versionNumber: versionNumberNext,
        title: old.title,
        contentJson: old.contentJson,
        authorId: ctx.userId,
        message: `Restored version ${versionNumber}`,
      })
      .returning({ id: pageVersions.id });
    if (!version) throw new ValidationError("Version could not be created");
    await tx
      .update(pages)
      .set({ title: old.title, currentVersionId: version.id, contentText: textFromJson(old.contentJson), updatedAt: now() })
      .where(eq(pages.id, page.id));
    await syncPageBacklinks(tx, workspaceId, page.id, old.contentJson);
    return versionNumberNext;
  });
  const { s: space } = await loadSpace(ctx, workspaceId, spaceKey).catch(() => ({ s: null, memberAccess: null }));
  if (space) {
    await notifyPageWatchers({ workspaceId, space, page: { ...page, title: old.title }, actorId: ctx.userId, type: "page_updated" });
  }
  return { versionNumber: next, conflict: false };
}
