import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pageDrafts, pages, pageTicketRefs, pageVersions } from "@/db/schema/wiki";
import { firePagePublished } from "@/lib/automations/triggers";
import type { EditorJson } from "@/lib/editor/validate-content";
import { ValidationError } from "@/lib/errors";
import { notifyPageMentions } from "@/lib/mentions";
import type { Ctx } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { now } from "@/lib/time";
import { type TicketRef, textFromJson, ticketRefsFromJson } from "./content";
import { mergeWikiDocs } from "./merge";
import { syncPageBacklinks } from "./page-links";
import type { PublishInput, SaveDraftInput } from "./schemas";
import { loadSpace, pageWithSpace } from "./shared";
import type { DraftListItem, DraftView, PublishResult } from "./types";
import { notifyPageWatchers } from "./watch";

export async function getDraft(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<DraftView | null> {
  await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:view");
  const [row] = await db
    .select()
    .from(pageDrafts)
    .where(and(eq(pageDrafts.pageId, pageId), eq(pageDrafts.userId, ctx.userId)));
  if (!row) return null;
  return {
    title: row.title,
    contentJson: row.contentJson,
    baseVersionId: row.baseVersionId,
    premergeContentJson: row.premergeContentJson,
    updatedAt: row.updatedAt.toISOString(),
  };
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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function commitVersion(
  tx: Tx,
  pageId: string,
  input: { title: string; contentJson: EditorJson; authorId: string; message?: string | null },
): Promise<{ versionNumber: number; versionId: string }> {
  const [maxRow] = await tx
    .select({ max: sql<number>`coalesce(max(${pageVersions.versionNumber}), 0)::int` })
    .from(pageVersions)
    .where(eq(pageVersions.pageId, pageId));
  const versionNumber = (maxRow?.max ?? 0) + 1;
  const [version] = await tx
    .insert(pageVersions)
    .values({
      pageId,
      versionNumber,
      title: input.title,
      contentJson: input.contentJson,
      authorId: input.authorId,
      message: input.message ?? null,
    })
    .returning({ id: pageVersions.id });
  if (!version) throw new ValidationError("Version could not be created");
  return { versionNumber, versionId: version.id };
}

type MergeOutcome = {
  content: EditorJson;
  title: string;
  conflictBlocks: number;
  titleConflict: boolean;
  /** The base could not be used for a merge although the page moved on: incoming content is kept wholesale and flagged as a conflict. */
  unmerged: boolean;
};

/** Three-way merge for a publish whose base is no longer current. Caller holds the page lock. */
async function mergeStalePublish(
  tx: Tx,
  pageId: string,
  fresh: { currentVersionId: string | null; title: string },
  input: { title: string; contentJson: EditorJson; baseVersionId?: string | null },
): Promise<MergeOutcome> {
  const yours = { content: input.contentJson, title: input.title, conflictBlocks: 0, titleConflict: false };
  const baseId = input.baseVersionId ?? null;
  if (fresh.currentVersionId === baseId) return { ...yours, unmerged: false };
  // The page moved on but there is no base (or no current) to merge against:
  // never overwrite silently, keep the legacy "flag the conflict" behaviour.
  if (!baseId || !fresh.currentVersionId) return { ...yours, unmerged: true };
  const load = async (id: string) =>
    (
      await tx
        .select({ title: pageVersions.title, contentJson: pageVersions.contentJson })
        .from(pageVersions)
        .where(and(eq(pageVersions.id, id), eq(pageVersions.pageId, pageId)))
        .limit(1)
    )[0];
  const [base, current] = await Promise.all([load(baseId), load(fresh.currentVersionId)]);
  if (!base || !current) return { ...yours, unmerged: true };
  const merged = mergeWikiDocs(base.contentJson as EditorJson, current.contentJson as EditorJson, input.contentJson);
  let title = input.title;
  let titleConflict = false;
  if (input.title === base.title) {
    title = fresh.title;
  } else if (fresh.title !== base.title && fresh.title !== input.title) {
    title = fresh.title;
    titleConflict = true;
  }
  return { content: merged.doc, title, conflictBlocks: merged.conflictBlocks, titleConflict, unmerged: false };
}

type PageRow = Awaited<ReturnType<typeof pageWithSpace>>;

/**
 * Shared publish pipeline: under the page lock, merge (unless `force`), commit
 * the next version, clear the draft of `draftOwnerId`, sync ticket refs, then
 * fire automations and notify watchers.
 */
async function mergeAndCommit(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  page: PageRow,
  input: {
    title: string;
    contentJson: EditorJson;
    baseVersionId: string | null;
    force: boolean;
    message: string | null;
    versionAuthorId: string;
    draftOwnerId: string;
    /** Keep the publisher's draft (merged content + pre-merge backup) when the merge conflicts, so they can resolve or Overwrite. */
    keepDraftOnConflict: boolean;
  },
): Promise<PublishResult> {
  let conflict = false;
  let conflictBlocks = 0;
  let mergedDoc: EditorJson | null = null;
  let resolvedTitle = input.title;
  // The content actually committed (after any merge), for the mention notifications below,
  // and the version it replaces, so only newly mentioned people are notified.
  const committedContent: { value: EditorJson } = { value: input.contentJson };
  // Read under the page lock (below) so two concurrent publishes cannot both diff against the same version.
  const previousContent: { value: unknown } = { value: null };
  const versionNumber = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${page.id}))`);
    const [fresh] = await tx
      .select({ currentVersionId: pages.currentVersionId, title: pages.title })
      .from(pages)
      .where(eq(pages.id, page.id))
      .limit(1);
    if (fresh?.currentVersionId) {
      const [previous] = await tx
        .select({ contentJson: pageVersions.contentJson })
        .from(pageVersions)
        .where(eq(pageVersions.id, fresh.currentVersionId))
        .limit(1);
      previousContent.value = previous?.contentJson ?? null;
    }
    let content = input.contentJson;
    if (fresh && !input.force) {
      const outcome = await mergeStalePublish(tx, page.id, fresh, input);
      content = outcome.content;
      resolvedTitle = outcome.title;
      conflictBlocks = outcome.conflictBlocks;
      conflict = outcome.unmerged || outcome.conflictBlocks > 0 || outcome.titleConflict;
      mergedDoc = conflict ? content : null;
    } else if (fresh) {
      conflict = fresh.currentVersionId !== input.baseVersionId;
    }
    committedContent.value = content;
    const committed = await commitVersion(tx, page.id, {
      title: resolvedTitle,
      contentJson: content,
      authorId: input.versionAuthorId,
      message: input.message,
    });
    await tx
      .update(pages)
      .set({ title: resolvedTitle, currentVersionId: committed.versionId, contentText: textFromJson(content), updatedAt: now() })
      .where(eq(pages.id, page.id));
    if (conflict && !input.force && input.keepDraftOnConflict) {
      const values = {
        title: resolvedTitle,
        contentJson: content,
        baseVersionId: committed.versionId,
        premergeContentJson: input.contentJson,
        updatedAt: now(),
      };
      await tx
        .insert(pageDrafts)
        .values({ pageId: page.id, userId: input.draftOwnerId, ...values })
        .onConflictDoUpdate({ target: [pageDrafts.pageId, pageDrafts.userId], set: values });
    } else {
      await tx.delete(pageDrafts).where(and(eq(pageDrafts.pageId, page.id), eq(pageDrafts.userId, input.draftOwnerId)));
    }
    await syncTicketRefs(tx, workspaceId, page.id, ticketRefsFromJson(content));
    await syncPageBacklinks(tx, workspaceId, page.id, content);
    return committed.versionNumber;
  });
  await firePagePublished(workspaceId, { pageId: page.id, spaceKey, title: resolvedTitle, versionNumber });
  const { s: space } = await loadSpace(ctx, workspaceId, spaceKey).catch(() => ({ s: null, memberAccess: null }));
  if (space) {
    // Mentions first, so a mentioned watcher gets one notification, not two.
    const mentioned = await notifyPageMentions({
      actorId: ctx.userId,
      workspaceId,
      page: { id: page.id, title: resolvedTitle, spaceId: page.spaceId, inheritSpaceAccess: page.inheritSpaceAccess },
      space,
      oldContent: previousContent.value,
      newContent: committedContent.value,
    });
    await notifyPageWatchers({
      workspaceId,
      space,
      page: { ...page, title: resolvedTitle },
      actorId: ctx.userId,
      type: versionNumber === 1 ? "page_published" : "page_updated",
      excludeUserIds: new Set(mentioned),
    });
  }
  return { versionNumber, conflict, conflictBlocks, mergedDoc };
}

/**
 * Publishes with Git-like semantics: fast-forward when the base is current,
 * a three-way merge when it is stale (non-overlapping block edits combine,
 * same-block edits become conflict blocks holding both versions), or the
 * incoming content wholesale when `force` is set (the overwrite escape hatch).
 */
export async function publish(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  input: PublishInput,
): Promise<PublishResult> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await assertBaseVersion(pageId, input.baseVersionId);
  return mergeAndCommit(ctx, workspaceId, spaceKey, page, {
    title: input.title,
    contentJson: input.contentJson,
    baseVersionId: input.baseVersionId ?? null,
    force: input.force ?? false,
    message: input.message ?? null,
    versionAuthorId: ctx.userId,
    draftOwnerId: ctx.userId,
    keepDraftOnConflict: true,
  });
}

/** All users' drafts on a page (editors only), newest first. */
export async function listDrafts(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<DraftListItem[]> {
  await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  const rows = await db
    .select({
      authorId: pageDrafts.userId,
      author: users.name,
      avatarKey: users.avatarKey,
      title: pageDrafts.title,
      updatedAt: pageDrafts.updatedAt,
      baseVersionId: pageDrafts.baseVersionId,
    })
    .from(pageDrafts)
    .innerJoin(users, eq(users.id, pageDrafts.userId))
    .where(eq(pageDrafts.pageId, pageId))
    .orderBy(desc(pageDrafts.updatedAt));
  return rows.map((row) => ({
    authorId: row.authorId,
    author: row.author,
    authorAvatarUrl: avatarSrc(row.authorId, row.avatarKey),
    title: row.title,
    updatedAt: row.updatedAt.toISOString(),
    baseVersionId: row.baseVersionId,
  }));
}

/** Publishes another user's draft by merging it into the current version (Git-like branch merge). */
export async function publishDraft(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
  draftAuthorId: string,
): Promise<PublishResult> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  const [draft] = await db
    .select()
    .from(pageDrafts)
    .where(and(eq(pageDrafts.pageId, page.id), eq(pageDrafts.userId, draftAuthorId)))
    .limit(1);
  if (!draft) throw new ValidationError("Draft not found", { authorId: "invalid" });
  const nameOf = async (id: string) => (await db.select({ name: users.name }).from(users).where(eq(users.id, id)).limit(1))[0]?.name;
  const [authorName, publisherName] = await Promise.all([nameOf(draftAuthorId), nameOf(ctx.userId)]);
  return mergeAndCommit(ctx, workspaceId, spaceKey, page, {
    title: draft.title ?? page.title,
    contentJson: draft.contentJson as EditorJson,
    baseVersionId: draft.baseVersionId,
    force: false,
    message:
      draftAuthorId === ctx.userId
        ? `Published ${authorName ?? "a"}'s draft`
        : `Published ${authorName ?? "a"}'s draft (published by ${publisherName ?? "an editor"})`,
    versionAuthorId: draftAuthorId,
    draftOwnerId: draftAuthorId,
    keepDraftOnConflict: false,
  });
}

/** Replaces the page's ticket refs with the ones found in the new content (inside the publish transaction). */
async function syncTicketRefs(tx: Tx, workspaceId: string, pageId: string, refs: TicketRef[]): Promise<void> {
  await tx.delete(pageTicketRefs).where(eq(pageTicketRefs.pageId, pageId));
  if (refs.length === 0) return;
  const rows = await tx
    .select({ key: projects.key, number: tickets.number, ticketId: tickets.id })
    .from(tickets)
    .innerJoin(projects, eq(tickets.projectId, projects.id))
    .where(
      and(
        eq(projects.workspaceId, workspaceId),
        inArray(projects.key, [...new Set(refs.map((ref) => ref.projectKey))]),
        inArray(tickets.number, [...new Set(refs.map((ref) => ref.number))]),
      ),
    );
  const wanted = new Set(refs.map((ref) => `${ref.projectKey}:${ref.number}`));
  const values = rows.filter((row) => wanted.has(`${row.key}:${row.number}`)).map((row) => ({ pageId, ticketId: row.ticketId }));
  if (values.length > 0) await tx.insert(pageTicketRefs).values(values).onConflictDoNothing();
}
