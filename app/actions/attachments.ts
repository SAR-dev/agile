"use server";

import type { ActionResult } from "@/lib/action-result";
import { remove } from "@/lib/attachments/download";
import { linkToComment } from "@/lib/attachments/link";
import { listForPage } from "@/lib/attachments/list";
import { attachmentIdSchema, linkToCommentSchema, pageIdSchema, requestUploadSchema } from "@/lib/attachments/schemas";
import type { AttachmentView, RequestUploadResult } from "@/lib/attachments/types";
import { cancelUpload, confirmUpload, requestUpload } from "@/lib/attachments/upload";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

export async function requestUploadAction(input: unknown): Promise<ActionResult<RequestUploadResult>> {
  return runAction(async () => {
    const data = requestUploadSchema.parse(input);
    const ctx = await requireCtx();
    return requestUpload(ctx, data);
  });
}

export async function confirmUploadAction(input: unknown): Promise<ActionResult<AttachmentView>> {
  return runAction(async () => {
    const data = attachmentIdSchema.parse(input);
    const ctx = await requireCtx();
    const view = await confirmUpload(ctx, data.attachmentId);
    refreshWorkspacePages();
    return view;
  });
}

export async function deleteAttachmentAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = attachmentIdSchema.parse(input);
    const ctx = await requireCtx();
    const removed = await remove(ctx, data.attachmentId);
    refreshWorkspacePages();
    return removed;
  });
}

export async function cancelUploadAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const data = attachmentIdSchema.parse(input);
    const ctx = await requireCtx();
    return cancelUpload(ctx, data.attachmentId);
  });
}

export async function listPageAttachmentsAction(input: unknown): Promise<ActionResult<AttachmentView[]>> {
  return runAction(async () => {
    const data = pageIdSchema.parse(input);
    const ctx = await requireCtx();
    return listForPage(ctx, data.pageId);
  });
}

export async function linkCommentAttachmentsAction(
  input: unknown,
): Promise<ActionResult<{ linked: number; attachments: import("@/lib/attachments/types").AttachmentView[] }>> {
  return runAction(async () => {
    const data = linkToCommentSchema.parse(input);
    const ctx = await requireCtx();
    return linkToComment(ctx, data.commentId, data.attachmentIds);
  });
}
