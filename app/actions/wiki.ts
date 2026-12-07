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
