"use server";

import type { ActionResult } from "@/lib/action-result";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { fetchLinkEmbed, type LinkEmbedData } from "@/lib/editor/link-embed";
import type { PageHit } from "@/lib/search/service";
import { globalSearch } from "@/lib/search/service";
import { discardDraft, getDraft, listDrafts, publish, publishDraft, saveDraft } from "@/lib/wiki/drafts";
import { addPageLabel, deletePageLabel, removePageLabel, renamePageLabel } from "@/lib/wiki/labels";
import type { PagePermissionView } from "@/lib/wiki/page-acl";
import { setPagePermissions } from "@/lib/wiki/page-acl";
import { type LinkablePage, type PageLinkTarget, resolvePageLinks, searchPagesForLink } from "@/lib/wiki/page-links";
import {
  archivePage,
  createPage,
  duplicatePage,
  linkTicketToPage,
  listMoveTargets,
  listTree,
  listTreeNavBranch,
  listTreeNavChildren,
  movePage,
  renamePage,
  restorePage,
} from "@/lib/wiki/pages";
import { togglePageReaction } from "@/lib/wiki/reactions";
import { ticketBacklinks } from "@/lib/wiki/read-model";
import * as schemas from "@/lib/wiki/schemas";
import { nudgeStalePageOwner } from "@/lib/wiki/stale";
import { createTemplate, createTemplateFromPage, deleteTemplate, listTemplates, updateTemplate } from "@/lib/wiki/templates";
import type {
  DraftView,
  PageBacklinkView,
  PageNavNode,
  PageNode,
  PageReactionView,
  PublishResult,
  TemplateView,
  VersionDetail,
  VersionView,
} from "@/lib/wiki/types";
import { clearPageVerification, setPageOwner, verifyPage } from "@/lib/wiki/verification";
import { getVersion, listVersions, restoreVersion } from "@/lib/wiki/versions";
import { togglePageWatch, toggleSpaceWatch, type WatchState } from "@/lib/wiki/watch";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/* --------------------------------- page tree --------------------------------- */

export async function listTreeAction(input: unknown): Promise<ActionResult<PageNode[]>> {
  return runAction(async () => {
    const data = schemas.spaceScope.parse(input);
    const ctx = await requireCtx();
    return listTree(ctx, data.workspaceId, data.spaceKey);
  });
}

/** Lazy page tree: the children of one page, fetched when a large space's tree expands it. */
export async function treeChildrenAction(input: unknown): Promise<ActionResult<PageNavNode[]>> {
  return runAction(async () => {
    const data = schemas.treeChildrenSchema.parse(input);
    const ctx = await requireCtx();
    return listTreeNavChildren(ctx, data.workspaceId, data.spaceKey, data.parentId);
  });
}

/** Lazy page tree: the children of every ancestor of a page, so a deep current page is reachable. */
export async function treeBranchAction(input: unknown): Promise<ActionResult<PageNavNode[]>> {
  return runAction(async () => {
    const data = schemas.treeBranchSchema.parse(input);
    const ctx = await requireCtx();
    return listTreeNavBranch(ctx, data.workspaceId, data.spaceKey, data.pageId);
  });
}

/** Candidate parents for the Move dialog; loaded when it opens instead of with every page view. */
export async function moveTargetsAction(input: unknown): Promise<ActionResult<{ id: string; title: string }[]>> {
  return runAction(async () => {
    const data = schemas.moveTargetsSchema.parse(input);
    const ctx = await requireCtx();
    return listMoveTargets(ctx, data.workspaceId, data.spaceKey, data.pageId);
  });
}

export async function createPageAction(input: unknown): Promise<ActionResult<{ id: string; title: string }>> {
  return runAction(async () => {
    const data = schemas.createPageSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createPage(ctx, data.workspaceId, data.spaceKey, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function renamePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.renamePageSchema.parse(input);
    const ctx = await requireCtx();
    await renamePage(ctx, data.workspaceId, data.spaceKey, data.pageId, data.title);
    refreshWorkspacePages();
    return null;
  });
}

export async function movePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.movePageSchema.parse(input);
    const ctx = await requireCtx();
    await movePage(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return null;
  });
}

export async function archivePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.archivePageSchema.parse(input);
    const ctx = await requireCtx();
    await archivePage(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return null;
  });
}

export async function duplicatePageAction(input: unknown): Promise<ActionResult<{ id: string; title: string }>> {
  return runAction(async () => {
    const data = schemas.archivePageSchema.parse(input);
    const ctx = await requireCtx();
    const duplicated = await duplicatePage(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return duplicated;
  });
}

export async function restorePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.restorePageSchema.parse(input);
    const ctx = await requireCtx();
    await restorePage(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return null;
  });
}

/* ------------------------------- drafts & versions ------------------------------ */

export async function getDraftAction(input: unknown): Promise<ActionResult<DraftView | null>> {
  return runAction(async () => {
    const data = schemas.discardDraftSchema.parse(input);
    const ctx = await requireCtx();
    return getDraft(ctx, data.workspaceId, data.spaceKey, data.pageId);
  });
}

export async function saveDraftAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.saveDraftSchema.parse(input);
    const ctx = await requireCtx();
    await saveDraft(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    return null;
  });
}

export async function discardDraftAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.discardDraftSchema.parse(input);
    const ctx = await requireCtx();
    await discardDraft(ctx, data.workspaceId, data.spaceKey, data.pageId);
    return null;
  });
}

export async function publishAction(input: unknown): Promise<ActionResult<PublishResult>> {
  return runAction(async () => {
    const data = schemas.publishSchema.parse(input);
    const ctx = await requireCtx();
    const result = await publish(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return result;
  });
}

export async function listVersionsAction(input: unknown): Promise<ActionResult<VersionView[]>> {
  return runAction(async () => {
    const data = schemas.discardDraftSchema.parse(input);
    const ctx = await requireCtx();
    return (await listVersions(ctx, data.workspaceId, data.spaceKey, data.pageId)).versions;
  });
}

export async function getVersionAction(input: unknown): Promise<ActionResult<VersionDetail>> {
  return runAction(async () => {
    const data = schemas.restoreVersionSchema.parse(input);
    const ctx = await requireCtx();
    return getVersion(ctx, data.workspaceId, data.spaceKey, data.pageId, data.versionNumber);
  });
}

export async function restoreVersionAction(input: unknown): Promise<ActionResult<PublishResult>> {
  return runAction(async () => {
    const data = schemas.restoreVersionSchema.parse(input);
    const ctx = await requireCtx();
    const result = await restoreVersion(ctx, data.workspaceId, data.spaceKey, data.pageId, data.versionNumber);
    refreshWorkspacePages();
    return result;
  });
}

export async function listDraftsAction(input: unknown) {
  return runAction(async () => {
    const data = schemas.listDraftsSchema.parse(input);
    const ctx = await requireCtx();
    return listDrafts(ctx, data.workspaceId, data.spaceKey, data.pageId);
  });
}

export async function publishDraftAction(input: unknown): Promise<ActionResult<PublishResult>> {
  return runAction(async () => {
    const data = schemas.publishDraftSchema.parse(input);
    const ctx = await requireCtx();
    const result = await publishDraft(ctx, data.workspaceId, data.spaceKey, data.pageId, data.authorId);
    refreshWorkspacePages();
    return result;
  });
}

/* --------------------------------- page links --------------------------------- */

/** Search pages the caller can link to (id, title and space key only). */
export async function pageLinkSearchAction(input: unknown): Promise<ActionResult<LinkablePage[]>> {
  return runAction(async () => {
    const data = schemas.pageLinkSearchSchema.parse(input);
    const ctx = await requireCtx();
    return searchPagesForLink(ctx, data.workspaceId, data.query);
  });
}

/** Resolve the page links of one document in a single batched, ACL-filtered query. */
export async function pageLinkResolveAction(input: unknown): Promise<ActionResult<PageLinkTarget[]>> {
  return runAction(async () => {
    const data = schemas.pageLinkResolveSchema.parse(input);
    const ctx = await requireCtx();
    return [...(await resolvePageLinks(ctx, data.workspaceId, data.ids)).values()];
  });
}

/** Wiki-wide page search for the wiki home dialog; spaces and pages are ACL-filtered by globalSearch. */
export async function searchWikiAction(input: unknown): Promise<ActionResult<PageHit[]>> {
  return runAction(async () => {
    const data = schemas.wikiSearchSchema.parse(input);
    const ctx = await requireCtx();
    const { pages } = await globalSearch(ctx, data.workspaceId, { q: data.query });
    return pages;
  });
}

/* --------------------------------- ticket refs --------------------------------- */

/** Links an ticket to a page from the reading view (appends a chip and publishes a version). */
export async function linkTicketToPageAction(input: unknown): Promise<ActionResult<{ versionNumber: number }>> {
  return runAction(async () => {
    const data = schemas.linkPageTicketSchema.parse(input);
    const ctx = await requireCtx();
    const result = await linkTicketToPage(ctx, data.workspaceId, data.spaceKey, data.pageId, data.ticketKey);
    refreshWorkspacePages();
    return result;
  });
}

export async function ticketBacklinksAction(input: unknown): Promise<ActionResult<PageBacklinkView[]>> {
  return runAction(async () => {
    const data = schemas.ticketBacklinksSchema.parse(input);
    const ctx = await requireCtx();
    return ticketBacklinks(ctx, data.workspaceId, data.ticketId);
  });
}

/* ---------------------------------- templates --------------------------------- */

export async function listTemplatesAction(input: unknown): Promise<ActionResult<TemplateView[]>> {
  return runAction(async () => {
    const data = schemas.scope.parse(input);
    const ctx = await requireCtx();
    return listTemplates(ctx, data.workspaceId);
  });
}

export async function createTemplateAction(input: unknown): Promise<ActionResult<TemplateView>> {
  return runAction(async () => {
    const data = schemas.createTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createTemplate(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateTemplateAction(input: unknown): Promise<ActionResult<TemplateView>> {
  return runAction(async () => {
    const data = schemas.updateTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await updateTemplate(ctx, data.workspaceId, data.templateId, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function deleteTemplateAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = schemas.deleteTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const deleted = await deleteTemplate(ctx, data.workspaceId, data.templateId);
    refreshWorkspacePages();
    return deleted;
  });
}

export async function createTemplateFromPageAction(input: unknown): Promise<ActionResult<TemplateView>> {
  return runAction(async () => {
    const data = schemas.createTemplateFromPageSchema.parse(input);
    const ctx = await requireCtx();
    const created = await createTemplateFromPage(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return created;
  });
}

/**
 * Fetches Open Graph metadata for a pasted URL (signed-in users only; the
 * fetch itself is SSRF-guarded in `lib/editor/link-embed.ts`).
 */
export async function fetchLinkEmbedAction(input: unknown): Promise<ActionResult<LinkEmbedData>> {
  return runAction(async () => {
    const data = schemas.fetchLinkEmbedSchema.parse(input);
    const ctx = await requireCtx();
    await checkRateLimit(`link-embed:${ctx.userId}`, 30, 60_000);
    return fetchLinkEmbed(data.url);
  });
}

export async function setPagePermissionsAction(input: unknown): Promise<ActionResult<PagePermissionView[]>> {
  return runAction(async () => {
    const data = schemas.setPagePermissionsSchema.parse(input);
    const ctx = await requireCtx();
    const grants = await setPagePermissions(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return grants;
  });
}

/** Assign or clear the accountable page owner (C1). */
export async function setPageOwnerAction(input: unknown): Promise<ActionResult<{ ownerId: string | null }>> {
  return runAction(async () => {
    const data = schemas.setPageOwnerSchema.parse(input);
    const ctx = await requireCtx();
    const result = await setPageOwner(ctx, data.workspaceId, data.spaceKey, data.pageId, data.ownerId);
    refreshWorkspacePages();
    return result;
  });
}

/** Mark a page verified, optionally setting its next review due date (C1). */
export async function verifyPageAction(input: unknown): Promise<ActionResult<{ verifiedAt: string; reviewDueOn: string | null }>> {
  return runAction(async () => {
    const data = schemas.verifyPageSchema.parse(input);
    const ctx = await requireCtx();
    const result = await verifyPage(ctx, data.workspaceId, data.spaceKey, data.pageId, data.reviewDueOn);
    refreshWorkspacePages();
    return result;
  });
}

/** Clear a page's verification stamp (C1; owner or space admin only). */
export async function clearPageVerificationAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.clearPageVerificationSchema.parse(input);
    const ctx = await requireCtx();
    await clearPageVerification(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return null;
  });
}

/** Remind a stale page's owner (C2); deduped over 7 days. */
export async function nudgeStalePageAction(input: unknown): Promise<ActionResult<{ notified: boolean }>> {
  return runAction(async () => {
    const data = schemas.nudgeStalePageSchema.parse(input);
    const ctx = await requireCtx();
    const result = await nudgeStalePageOwner(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return result;
  });
}

/** Toggle the caller's page watch subscription (C3/F9). */
export async function togglePageWatchAction(input: unknown): Promise<ActionResult<WatchState>> {
  return runAction(async () => {
    const data = schemas.togglePageWatchSchema.parse(input);
    const ctx = await requireCtx();
    const state = await togglePageWatch(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return state;
  });
}

/** Toggle the caller's space watch subscription (C3/F9). */
export async function toggleSpaceWatchAction(input: unknown): Promise<ActionResult<WatchState>> {
  return runAction(async () => {
    const data = schemas.toggleSpaceWatchSchema.parse(input);
    const ctx = await requireCtx();
    const state = await toggleSpaceWatch(ctx, data.workspaceId, data.spaceKey);
    refreshWorkspacePages();
    return state;
  });
}

export async function togglePageReactionAction(input: unknown): Promise<ActionResult<PageReactionView[]>> {
  return runAction(async () => {
    const data = schemas.togglePageReactionSchema.parse(input);
    const ctx = await requireCtx();
    return togglePageReaction(ctx, data.workspaceId, data.spaceKey, data.pageId, data.emoji);
  });
}

/** Add a label to a page (edit access). Returns the page's labels. */
export async function addPageLabelAction(input: unknown): Promise<ActionResult<string[]>> {
  return runAction(async () => {
    const data = schemas.addPageLabelSchema.parse(input);
    const ctx = await requireCtx();
    const labels = await addPageLabel(ctx, data.workspaceId, data.spaceKey, data.pageId, data.label);
    refreshWorkspacePages();
    return labels;
  });
}

/** Remove a label from a page (edit access). Returns the page's labels. */
export async function removePageLabelAction(input: unknown): Promise<ActionResult<string[]>> {
  return runAction(async () => {
    const data = schemas.removePageLabelSchema.parse(input);
    const ctx = await requireCtx();
    const labels = await removePageLabel(ctx, data.workspaceId, data.spaceKey, data.pageId, data.label);
    refreshWorkspacePages();
    return labels;
  });
}

/** Rename a label across the pages of one space (space admins, from the labels view). */
export async function renamePageLabelAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.renamePageLabelSchema.parse(input);
    const ctx = await requireCtx();
    await renamePageLabel(ctx, data.workspaceId, data.spaceKey, data.from, data.to);
    refreshWorkspacePages();
    return null;
  });
}

/** Delete a label from the pages of one space (space admins, from the labels view). */
export async function deletePageLabelAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.deletePageLabelSchema.parse(input);
    const ctx = await requireCtx();
    await deletePageLabel(ctx, data.workspaceId, data.spaceKey, data.label);
    refreshWorkspacePages();
    return null;
  });
}
