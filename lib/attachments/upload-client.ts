import { cancelUploadAction, confirmUploadAction, requestUploadAction } from "@/app/actions/attachments";
import type { AttachmentView } from "@/lib/attachments/types";

import type { UploadContext } from "@/lib/images/context";

/**
 * The parent an uploaded file belongs to: an ticket, a wiki page or a meeting. `context` selects the image policy;
 * it defaults from the parent kind (page → wiki, ticket and meeting → ticket).
 */
export type UploadParent = ({ ticketId: string } | { pageId: string } | { meetingId: string }) & { context?: UploadContext };

export type UploadHandle = {
  /** Resolves with the confirmed attachment; rejects with a user-facing message. */
  promise: Promise<AttachmentView>;
  /** Stops the transfer and removes the pending row so it stops counting toward quota. */
  abort: () => void;
};

type Pending = { aborted: boolean; xhr: XMLHttpRequest | null };

/**
 * The presigned PUT itself. `XMLHttpRequest` rather than `fetch` because only it
 * reports `upload.onprogress` and can be aborted mid-flight.
 */
export const UPLOAD_UNREACHABLE = "The upload could not reach the server";

function put(
  url: string,
  contentType: string,
  file: File,
  onProgress: ((percent: number) => void) | undefined,
  pending: Pending,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    pending.xhr = xhr;
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onload = () => {
      pending.xhr = null;
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload failed (HTTP ${xhr.status})`));
    };
    xhr.onerror = () => {
      pending.xhr = null;
      reject(new Error(UPLOAD_UNREACHABLE));
    };
    xhr.onabort = () => {
      pending.xhr = null;
      reject(new DOMException("Upload canceled", "AbortError"));
    };
    xhr.send(file);
  });
}

/**
 * Browser-side two-phase upload with progress and cancellation: request a presigned
 * PUT, upload the bytes, then confirm so the server re-checks size and type.
 * Throws with a user-facing message.
 */
export function startUpload(parent: UploadParent, file: File, onProgress?: (percent: number) => void): UploadHandle {
  const pending: Pending = { aborted: false, xhr: null };

  const abandon = async (attachmentId: string) => {
    try {
      await cancelUploadAction({ attachmentId });
    } catch {
      // Best effort: the row is cleaned up by the pending-row sweeper either way.
    }
  };

  const promise = (async () => {
    const request = await requestUploadAction({
      ...parent,
      context: parent.context ?? ("pageId" in parent ? "wiki" : "ticket"),
      filename: file.name,
      sizeBytes: file.size,
      mimeType: file.type || "application/octet-stream",
    });
    if (!request.ok) throw new Error(request.error.message);
    const attachmentId = request.data.attachmentId;
    try {
      if (pending.aborted) throw new DOMException("Upload canceled", "AbortError");
      await put(request.data.uploadUrl, request.data.contentType, file, onProgress, pending);
      if (pending.aborted) throw new DOMException("Upload canceled", "AbortError");
    } catch (error) {
      await abandon(attachmentId);
      throw error;
    }
    const confirmed = await confirmUploadAction({ attachmentId });
    if (!confirmed.ok) throw new Error(confirmed.error.message);
    return confirmed.data;
  })();

  return {
    promise,
    abort: () => {
      pending.aborted = true;
      pending.xhr?.abort();
    },
  };
}

/** Sequential two-phase upload; resolves with the confirmed attachment. */
export async function uploadFile(parent: UploadParent, file: File, onProgress?: (percent: number) => void): Promise<AttachmentView> {
  return startUpload(parent, file, onProgress).promise;
}

/** Ticket-scoped convenience wrapper. */
export function uploadTicketFile(
  ticketId: string,
  file: File,
  onProgress?: (percent: number) => void,
  context: UploadContext = "ticket",
): Promise<AttachmentView> {
  return uploadFile({ ticketId, context }, file, onProgress);
}

/** Clipboard images arrive nameless; give pasted screenshots a stable, dated name. */
export function screenshotFileName(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `screenshot-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.png`;
}

/** Wrap a nameless clipboard image in a File with a usable name. */
export function namedCopy(file: File, name: string): File {
  return file.name ? file : new File([file], name, { type: file.type, lastModified: file.lastModified });
}
