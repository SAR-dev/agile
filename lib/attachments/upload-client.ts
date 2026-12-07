import { confirmUploadAction, requestUploadAction } from "@/app/actions/attachments";
import type { AttachmentView } from "@/lib/attachments/service";

/**
 * Browser-side two-phase upload for issue-scoped files: request a presigned
 * PUT, upload the bytes, then confirm so the server re-checks size and type.
 * Returns the ready attachment view; throws with a user-facing message.
 */
export async function uploadIssueFile(issueId: string, file: File): Promise<AttachmentView> {
  const request = await requestUploadAction({
    issueId,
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
