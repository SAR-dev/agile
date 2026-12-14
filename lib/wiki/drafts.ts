import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { pageDrafts, pageIssueRefs, pages, pageVersions } from "@/db/schema/wiki";
import { firePagePublished } from "@/lib/automations/triggers";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { type IssueRef, issueRefsFromJson, textFromJson } from "./content";
import type { PublishInput, SaveDraftInput } from "./schemas";
import { loadSpace, pageWithSpace } from "./shared";
import type { DraftView, PublishResult } from "./types";
import { notifyPageWatchers } from "./watch";

export async function getDraft(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<DraftView | null> {
  await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const [row] = await db
    .select()
    .from(pageDrafts)
    .where(and(eq(pageDrafts.pageId, pageId), eq(pageDrafts.userId, ctx.userId)));
  if (!row) return null;
  return { title: row.title, contentJson: row.contentJson, baseVersionId: row.baseVersionId, updatedAt: row.updatedAt.toISOString() };
}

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
  await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await assertBaseVersion(pageId, input.baseVersionId);
  const values = { title: input.title, contentJson: input.contentJson, baseVersionId: input.baseVersionId, updatedAt: now() };
  await db
    .insert(pageDrafts)
    .values({ pageId, userId: ctx.userId, ...values })
    .onConflictDoUpdate({ target: [pageDrafts.pageId, pageDrafts.userId], set: values });
}

export async function discardDraft(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.delete(pageDrafts).where(and(eq(pageDrafts.pageId, pageId), eq(pageDrafts.userId, ctx.userId)));
}

/**
 * Last-write-wins publish: always creates the next version, but flags a
 * conflict when the version the editor started from is no longer current.
 */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function publish(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: PublishInput,
): Promise<PublishResult> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await assertBaseVersion(pageId, input.baseVersionId);

  // One transaction (audit M7): version allocation, page update and ref sync
  // commit or roll back together; the advisory lock serializes publishers.
  // The conflict flag is computed inside the lock from a fresh read, so a
  // publish landing between the page load and the lock cannot be missed.
  let conflict = page.currentVersionId !== input.baseVersionId;
  const versionNumber = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${page.id}))`);
    const [fresh] = await tx.select({ currentVersionId: pages.currentVersionId }).from(pages).where(eq(pages.id, page.id)).limit(1);
    if (fresh) conflict = fresh.currentVersionId !== input.baseVersionId;
    const [maxRow] = await tx
      .select({ max: sql<number>`coalesce(max(${pageVersions.versionNumber}), 0)::int` })
      .from(pageVersions)
      .where(eq(pageVersions.pageId, page.id));
    const next = (maxRow?.max ?? 0) + 1;
    const [version] = await tx
      .insert(pageVersions)
      .values({
        pageId: page.id,
        versionNumber: next,
        title: input.title,
        contentJson: input.contentJson,
        authorId: ctx.userId,
        message: input.message,
      })
      .returning({ id: pageVersions.id });
    if (!version) throw new ValidationError("Version could not be created");
    await tx
      .update(pages)
      .set({
        title: input.title,
        currentVersionId: version.id,
        contentText: textFromJson(input.contentJson),
        updatedAt: now(),
      })
      .where(eq(pages.id, page.id));
    await tx.delete(pageDrafts).where(and(eq(pageDrafts.pageId, page.id), eq(pageDrafts.userId, ctx.userId)));
    await syncIssueRefs(tx, workspaceId, page.id, issueRefsFromJson(input.contentJson));
    return next;
  });
  await firePagePublished(workspaceId, { pageId: page.id, spaceKey, title: input.title, versionNumber });
  // Watchers (C3/F9): first publish reads as published, later ones as updated.
  const { s: space } = await loadSpace(ctx, workspaceId, spaceKey).catch(() => ({ s: null, memberAccess: null }));
  if (space) {
    await notifyPageWatchers({
      workspaceId,
      space,
      page: { ...page, title: input.title },
      actorId: ctx.userId,
      type: versionNumber === 1 ? "page_published" : "page_updated",
    });
  }
  return { versionNumber, conflict };
}

/** Replaces the page's issue refs with the ones found in the new content (inside the publish transaction). */
async function syncIssueRefs(tx: Tx, workspaceId: string, pageId: string, refs: IssueRef[]): Promise<void> {
  await tx.delete(pageIssueRefs).where(eq(pageIssueRefs.pageId, pageId));
  if (refs.length === 0) return;
  const rows = await tx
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
  if (values.length > 0) await tx.insert(pageIssueRefs).values(values).onConflictDoNothing();
}
