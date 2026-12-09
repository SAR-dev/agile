"use server";

import type { ActionResult } from "@/lib/action-result";
import * as schemas from "@/lib/wiki/schemas";
import * as service from "@/lib/wiki/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/* ----------------------------------- spaces ---------------------------------- */

export async function listSpacesAction(input: unknown): Promise<ActionResult<service.SpaceView[]>> {
  return runAction(async () => {
    const data = schemas.scope.parse(input);
    const ctx = await requireCtx();
    return service.listSpaces(ctx, data.workspaceId);
  });
}

export async function createSpaceAction(input: unknown): Promise<ActionResult<service.SpaceView>> {
  return runAction(async () => {
    const data = schemas.createSpaceSchema.parse(input);
    const ctx = await requireCtx();
    const created = await service.createSpace(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function updateSpaceAction(input: unknown): Promise<ActionResult<service.SpaceView>> {
  return runAction(async () => {
    const data = schemas.updateSpaceSchema.parse(input);
    const ctx = await requireCtx();
    const updated = await service.updateSpace(ctx, data.workspaceId, data.spaceKey, data);
    refreshWorkspacePages();
    return updated;
  });
}

export async function setSpaceMemberAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.setSpaceMemberSchema.parse(input);
    const ctx = await requireCtx();
    await service.setSpaceMember(ctx, data.workspaceId, data.spaceKey, data.userId, data.access);
    refreshWorkspacePages();
    return null;
  });
}

export async function removeSpaceMemberAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.removeSpaceMemberSchema.parse(input);
    const ctx = await requireCtx();
    await service.removeSpaceMember(ctx, data.workspaceId, data.spaceKey, data.userId);
    refreshWorkspacePages();
    return null;
  });
}

export async function archiveSpaceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.archiveSpaceSchema.parse(input);
    const ctx = await requireCtx();
    await service.archiveSpace(ctx, data.workspaceId, data.spaceKey);
    refreshWorkspacePages();
    return null;
  });
}

export async function restoreSpaceAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.archiveSpaceSchema.parse(input);
    const ctx = await requireCtx();
    await service.restoreSpace(ctx, data.workspaceId, data.spaceKey);
    refreshWorkspacePages();
    return null;
  });
}

/* --------------------------------- page tree --------------------------------- */

export async function listTreeAction(input: unknown): Promise<ActionResult<service.PageNode[]>> {
  return runAction(async () => {
    const data = schemas.spaceScope.parse(input);
    const ctx = await requireCtx();
    return service.listTree(ctx, data.workspaceId, data.spaceKey);
  });
}

export async function createPageAction(input: unknown): Promise<ActionResult<{ id: string; title: string }>> {
  return runAction(async () => {
    const data = schemas.createPageSchema.parse(input);
    const ctx = await requireCtx();
    const created = await service.createPage(ctx, data.workspaceId, data.spaceKey, data);
    refreshWorkspacePages();
    return created;
  });
}

export async function renamePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.renamePageSchema.parse(input);
    const ctx = await requireCtx();
    await service.renamePage(ctx, data.workspaceId, data.spaceKey, data.pageId, data.title);
    refreshWorkspacePages();
    return null;
  });
}

export async function movePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.movePageSchema.parse(input);
    const ctx = await requireCtx();
    await service.movePage(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return null;
  });
}

export async function archivePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.archivePageSchema.parse(input);
    const ctx = await requireCtx();
    await service.archivePage(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return null;
  });
}

export async function restorePageAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.restorePageSchema.parse(input);
    const ctx = await requireCtx();
    await service.restorePage(ctx, data.workspaceId, data.spaceKey, data.pageId);
    refreshWorkspacePages();
    return null;
  });
}

/* ------------------------------- drafts & versions ------------------------------ */

export async function getDraftAction(input: unknown): Promise<ActionResult<service.DraftView | null>> {
  return runAction(async () => {
    const data = schemas.discardDraftSchema.parse(input);
    const ctx = await requireCtx();
    return service.getDraft(ctx, data.workspaceId, data.spaceKey, data.pageId);
  });
}

export async function saveDraftAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.saveDraftSchema.parse(input);
    const ctx = await requireCtx();
    await service.saveDraft(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    return null;
  });
}

export async function discardDraftAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.discardDraftSchema.parse(input);
    const ctx = await requireCtx();
    await service.discardDraft(ctx, data.workspaceId, data.spaceKey, data.pageId);
    return null;
  });
}

export async function publishAction(input: unknown): Promise<ActionResult<service.PublishResult>> {
  return runAction(async () => {
    const data = schemas.publishSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.publish(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return result;
  });
}

export async function listVersionsAction(input: unknown): Promise<ActionResult<service.VersionView[]>> {
  return runAction(async () => {
    const data = schemas.discardDraftSchema.parse(input);
    const ctx = await requireCtx();
    return service.listVersions(ctx, data.workspaceId, data.spaceKey, data.pageId);
  });
}

export async function getVersionAction(input: unknown): Promise<ActionResult<service.VersionDetail>> {
  return runAction(async () => {
    const data = schemas.restoreVersionSchema.parse(input);
    const ctx = await requireCtx();
    return service.getVersion(ctx, data.workspaceId, data.spaceKey, data.pageId, data.versionNumber);
  });
}

export async function restoreVersionAction(input: unknown): Promise<ActionResult<service.PublishResult>> {
  return runAction(async () => {
    const data = schemas.restoreVersionSchema.parse(input);
    const ctx = await requireCtx();
    const result = await service.restoreVersion(ctx, data.workspaceId, data.spaceKey, data.pageId, data.versionNumber);
    refreshWorkspacePages();
    return result;
  });
}

/* --------------------------------- issue refs --------------------------------- */

export async function issueBacklinksAction(input: unknown): Promise<ActionResult<service.PageBacklinkView[]>> {
  return runAction(async () => {
    const data = schemas.issueBacklinksSchema.parse(input);
    const ctx = await requireCtx();
    return service.issueBacklinks(ctx, data.workspaceId, data.issueId);
  });
}

/* ---------------------------------- templates --------------------------------- */

export async function listTemplatesAction(input: unknown): Promise<ActionResult<service.TemplateView[]>> {
  return runAction(async () => {
    const data = schemas.scope.parse(input);
    const ctx = await requireCtx();
    return service.listTemplates(ctx, data.workspaceId);
  });
}

export async function createTemplateAction(input: unknown): Promise<ActionResult<service.TemplateView>> {
  return runAction(async () => {
    const data = schemas.createTemplateSchema.parse(input);
    const ctx = await requireCtx();
    const created = await service.createTemplate(ctx, data.workspaceId, data);
    refreshWorkspacePages();
    return created;
  });
}

/* -------------------------------- page comments ------------------------------- */

export async function listPageCommentsAction(input: unknown): Promise<ActionResult<service.PageCommentView[]>> {
  return runAction(async () => {
    const data = schemas.discardDraftSchema.parse(input);
    const ctx = await requireCtx();
    return service.listPageComments(ctx, data.workspaceId, data.spaceKey, data.pageId);
  });
}

export async function addPageCommentAction(input: unknown): Promise<ActionResult<service.PageCommentView>> {
  return runAction(async () => {
    const data = schemas.pageCommentSchema.parse(input);
    const ctx = await requireCtx();
    const comment = await service.addPageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return comment;
  });
}

export async function updatePageCommentAction(input: unknown): Promise<ActionResult<service.PageCommentView>> {
  return runAction(async () => {
    const data = schemas.updatePageCommentSchema.parse(input);
    const ctx = await requireCtx();
    const comment = await service.updatePageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId, data);
    return comment;
  });
}

export async function deletePageCommentAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.deletePageCommentSchema.parse(input);
    const ctx = await requireCtx();
    await service.deletePageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId);
    refreshWorkspacePages();
    return null;
  });
}

export async function resolvePageCommentAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.resolvePageCommentSchema.parse(input);
    const ctx = await requireCtx();
    await service.resolvePageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId, data.resolved);
    refreshWorkspacePages();
    return null;
  });
}
