/**
 * Client-safe URL helpers for the attachment download route
 * (`/api/attachments/:id/download`). Kept free of server imports so
 * components can use them.
 */

/** Same file, served with `Content-Disposition: attachment` so the browser saves it instead of rendering it. */
export function forceDownloadUrl(downloadUrl: string): string {
  return `${downloadUrl}${downloadUrl.includes("?") ? "&" : "?"}download=1`;
}
