"use server";

import type { ActionResult } from "@/lib/action-result";
import { attachmentIdSchema, linkToCommentSchema, pageIdSchema, requestUploadSchema } from "@/lib/attachments/schemas";
import * as service from "@/lib/attachments/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function requestUploadAction(input: unknown): Promise<ActionResult<service.RequestUploadResult>> {
  return runAction(async () => {
    const data = requestUploadSchema.parse(input);
    const ctx = await requireCtx();
    return service.requestUpload(ctx, data);
  });
}

export async function confirmUploadAction(input: unknown): Promise<ActionResult<service.AttachmentView>> {
  return runAction(async () => {
    const data = attachmentIdSchema.parse(input);
    const ctx = await requireCtx();
    const view = await service.confirmUpload(ctx, data.attachmentId);
    refreshWorkspacePages();
    return view;
  });
}

export async function deleteAttachmentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = attachmentIdSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await service.remove(ctx, data.attachmentId);
    refreshWorkspacePages();
    return removed;
  });
}

export async function cancelUploadAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = attachmentIdSchema.parse(input);
    const ctx = await requireCtx();
    return service.cancelUpload(ctx, data.attachmentId);
  });
}

export async function listPageAttachmentsAction(input: unknown): Promise<ActionResult<service.AttachmentView[]>> {
  return runAction(async () => {
    const data = pageIdSchema.parse(input);
    const ctx = await requireCtx();
    return service.listForPage(ctx, data.pageId);
  });
}

export async function linkCommentAttachmentsAction(input: unknown): Promise<ActionResult<{ linked: number }>> {
  return runAction(async () => {
    const data = linkToCommentSchema.parse(input);
    const ctx = await requireCtx();
    return service.linkToComment(ctx, data.commentId, data.attachmentIds);
  });
}
