/**
 * Attachment domain barrel. Implementation lives in `./list`, `./upload`,
 * `./download` and `./link`, with shared helpers in `./shared`; this file
 * preserves the original import path (`@/lib/attachments/service`).
 */
export { downloadUrl, remove } from "./download";
export { linkToComment } from "./link";
export { listForComments, listForIssue, listForPage, listForWorkspace } from "./list";
export type { AttachmentView, RequestUploadResult, WorkspaceFileView } from "./types";
export { cancelUpload, confirmUpload, requestUpload } from "./upload";
