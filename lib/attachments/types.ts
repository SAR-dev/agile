/** A serializable attachment for the client. */
export type AttachmentView = {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  kind: "image" | "file";
  downloadUrl: string;
  uploadedBy: { id: string; name: string };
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
  /** Issue key (`ENG-42`) or wiki space key so the storage table can link back. */
  attachedTo: string;
  uploader: { id: string; name: string };
  createdAt: string;
};
