"use server";

import type { ActionResult } from "@/lib/action-result";
import {
  addPageComment,
  deletePageComment,
  listClosedPageComments,
  listPageComments,
  pinPageComment,
  resolvePageComment,
  togglePageCommentReaction,
  updatePageComment,
} from "@/lib/wiki/page-comments";
import * as schemas from "@/lib/wiki/schemas";
import type { ClosedPageCommentPage, PageCommentPage, PageCommentView } from "@/lib/wiki/types";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/* -------------------------------- page comments ------------------------------- */

export async function listPageCommentsAction(input: unknown): Promise<ActionResult<PageCommentPage>> {
  return runAction(async () => {
    const data = schemas.listPageCommentsSchema.parse(input);
    const ctx = await requireCtx();
    return listPageComments(ctx, data.workspaceId, data.spaceKey, data.pageId, { cursor: data.cursor, commentId: data.commentId });
  });
}

export async function listClosedPageCommentsAction(input: unknown): Promise<ActionResult<ClosedPageCommentPage>> {
  return runAction(async () => {
    const data = schemas.listPageCommentsSchema.parse(input);
    const ctx = await requireCtx();
    return listClosedPageComments(ctx, data.workspaceId, data.spaceKey, data.pageId, { cursor: data.cursor, commentId: data.commentId });
  });
}

export async function addPageCommentAction(input: unknown): Promise<ActionResult<PageCommentView>> {
  return runAction(async () => {
    const data = schemas.pageCommentSchema.parse(input);
    const ctx = await requireCtx();
    const comment = await addPageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data);
    refreshWorkspacePages();
    return comment;
  });
}

export async function updatePageCommentAction(input: unknown): Promise<ActionResult<PageCommentView>> {
  return runAction(async () => {
    const data = schemas.updatePageCommentSchema.parse(input);
    const ctx = await requireCtx();
    const comment = await updatePageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId, data);
    return comment;
  });
}

export async function deletePageCommentAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.deletePageCommentSchema.parse(input);
    const ctx = await requireCtx();
    await deletePageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId);
    refreshWorkspacePages();
    return null;
  });
}

export async function resolvePageCommentAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.resolvePageCommentSchema.parse(input);
    const ctx = await requireCtx();
    await resolvePageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId, data.resolved);
    refreshWorkspacePages();
    return null;
  });
}

export async function pinPageCommentAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.pinPageCommentSchema.parse(input);
    const ctx = await requireCtx();
    await pinPageComment(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId, data.pinned);
    refreshWorkspacePages();
    return null;
  });
}

export async function togglePageCommentReactionAction(input: unknown): Promise<ActionResult<null>> {
  return runAction(async () => {
    const data = schemas.togglePageCommentReactionSchema.parse(input);
    const ctx = await requireCtx();
    await togglePageCommentReaction(ctx, data.workspaceId, data.spaceKey, data.pageId, data.commentId, data.emoji);
    return null;
  });
}
