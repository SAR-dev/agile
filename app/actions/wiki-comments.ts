"use server";

import type { ActionResult } from "@/lib/action-result";
import * as schemas from "@/lib/wiki/schemas";
import * as service from "@/lib/wiki/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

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
