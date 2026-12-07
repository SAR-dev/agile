import { confirmUploadAction, requestUploadAction } from "@/app/actions/attachments";
import type { AttachmentView } from "@/lib/attachments/service";

/** The parent an uploaded file belongs to: an issue or a wiki page. */
export type UploadParent = { issueId: string } | { pageId: string };

/**
 * Browser-side two-phase upload: request a presigned PUT, upload the bytes,
 * then confirm so the server re-checks size and type. Returns the ready
 * attachment view; throws with a user-facing message.
 */
export async function uploadFile(parent: UploadParent, file: File): Promise<AttachmentView> {
  const request = await requestUploadAction({
    ...parent,
    filename: file.name,
    sizeBytes: file.size,
    mimeType: file.type || "application/octet-stream",
  });
  if (!request.ok) throw new Error(request.error.message);

  const put = await fetch(request.data.uploadUrl, {
    method: request.data.method,
    headers: { "Content-Type": request.data.contentType },
    body: file,
  });
  if (!put.ok) throw new Error(`Upload failed (HTTP ${put.status})`);

  const confirmed = await confirmUploadAction({ attachmentId: request.data.attachmentId });
  if (!confirmed.ok) throw new Error(confirmed.error.message);
  return confirmed.data;
}

/** Issue-scoped convenience wrapper. */
export function uploadIssueFile(issueId: string, file: File): Promise<AttachmentView> {
  return uploadFile({ issueId }, file);
}
