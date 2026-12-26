/** A serializable attachment for the client. */
export type AttachmentView = {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  kind: "image" | "file";
  /** True when server-side processing produced the stored file (the uploaded original may differ or no longer exist). */
  processed?: boolean;
  /** Background video compression: waiting or running, or failed with the original kept. Absent otherwise. */
  processingStatus?: "queued" | "processing" | "failed";
  downloadUrl: string;
  /** Thumbnail URL for images (falls back to the original when no thumbnail exists). */
  previewUrl?: string;
  uploadedBy: { id: string; name: string; avatarUrl?: string | null };
  createdAt: string;
};

export type RequestUploadResult = {
  attachmentId: string;
  /** Presigned URL the browser PUTs the raw bytes to. */
  uploadUrl: string;
  method: "PUT";
  contentType: string;
  expiresInSeconds: number;
};

export type WorkspaceFileView = {
  id: string;
  name: string;
  sizeBytes: number;
  kind: "image" | "document" | "archive";
  /** Ticket key (`ENG-42`) or wiki space key so the storage table can link back. */
  attachedTo: string;
  uploader: { id: string; name: string };
  createdAt: string;
};
