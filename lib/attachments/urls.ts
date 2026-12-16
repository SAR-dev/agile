/**
 * Client-safe URL helpers for the attachment download route
 * (`/api/attachments/:id/download`). Kept free of server imports so
 * components can use them.
 */

/** Same file, served with `Content-Disposition: attachment` so the browser saves it instead of rendering it. */
export function forceDownloadUrl(downloadUrl: string): string {
  return `${downloadUrl}${downloadUrl.includes("?") ? "&" : "?"}download=1`;
}

/** The canonical inline download path for an attachment id (the form editor documents store). */
export function attachmentDownloadUrl(attachmentId: string): string {
  return `/api/attachments/${attachmentId}/download`;
}

const ATTACHMENT_DOWNLOAD_RE = /^\/api\/attachments\/([0-9a-fA-F-]{36})\/download(?:\?.*)?$/;

/** Extract the attachment id from a canonical download path, or null. */
export function attachmentIdFromDownloadUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return ATTACHMENT_DOWNLOAD_RE.exec(url.trim())?.[1] ?? null;
}
