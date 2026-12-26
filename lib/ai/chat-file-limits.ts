/** Limits for files uploaded to a project chat, shared by the server and the browser. */
export const MAX_FILES_PER_QUESTION = 3;
export const MAX_FILES_PER_CHAT = 10;
/** Characters of file text sent with one question, on top of the project context. */
export const CHAT_FILE_TEXT_CAP = 20_000;
export const MAX_PDF_PAGES = 50;
/** Longest side of a stored image, in pixels. */
export const MAX_CHAT_IMAGE_SIDE = 1568;
/** Images sent to the model with one question, newest first. */
export const MAX_IMAGES_PER_REQUEST = 3;

export type ChatFileKind = "text" | "pdf" | "image";

export const MAX_CHAT_FILE_BYTES: Record<ChatFileKind, number> = {
  text: 1024 * 1024,
  pdf: 10 * 1024 * 1024,
  image: 5 * 1024 * 1024,
};
export const LARGEST_CHAT_FILE_BYTES = Math.max(...Object.values(MAX_CHAT_FILE_BYTES));

export const CHAT_IMAGE_MIME_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

export const CHAT_FILE_TYPES: Record<string, string> = {
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  log: "text/plain",
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** What a workspace owner has allowed besides text files, which are always accepted. */
export type ChatUploads = { pdf: boolean; images: boolean };
export const TEXT_UPLOADS_ONLY: ChatUploads = { pdf: false, images: false };

export function chatKindAllowed(kind: ChatFileKind, uploads: ChatUploads): boolean {
  if (kind === "pdf") return uploads.pdf;
  return kind === "image" ? uploads.images : true;
}

/** The `accept` list of the file picker: only what the workspace allows. */
export function chatFileAccept(uploads: ChatUploads): string {
  return Object.entries(CHAT_FILE_TYPES)
    .filter(([, mime]) => chatKindAllowed(chatFileKind(mime), uploads))
    .map(([ext]) => `.${ext}`)
    .join(",");
}

export type ChatFileView = { id: string; name: string; sizeBytes: number };

export type ChatFileProblem = "type" | "size" | "empty" | "pdfOff" | "imagesOff";

export function chatFileType(filename: string): string | undefined {
  const dot = filename.lastIndexOf(".");
  const ext = dot < 0 ? "" : filename.slice(dot + 1).toLowerCase();
  return Object.hasOwn(CHAT_FILE_TYPES, ext) ? CHAT_FILE_TYPES[ext] : undefined;
}

export function chatFileKind(mimeType: string): ChatFileKind {
  if (mimeType === "application/pdf") return "pdf";
  return CHAT_IMAGE_MIME_TYPES.includes(mimeType) ? "image" : "text";
}

export function isChatImageName(filename: string): boolean {
  const mimeType = chatFileType(filename);
  return mimeType !== undefined && chatFileKind(mimeType) === "image";
}

export function chatFileProblem(filename: string, sizeBytes: number, uploads = TEXT_UPLOADS_ONLY): ChatFileProblem | null {
  const mimeType = chatFileType(filename);
  if (!mimeType) return "type";
  const kind = chatFileKind(mimeType);
  if (!chatKindAllowed(kind, uploads)) return kind === "pdf" ? "pdfOff" : "imagesOff";
  if (sizeBytes <= 0) return "empty";
  return sizeBytes > MAX_CHAT_FILE_BYTES[kind] ? "size" : null;
}

/** The `errors.ai` message for each problem. */
export const CHAT_FILE_PROBLEM_KEYS = {
  type: "fileType",
  size: "fileSize",
  empty: "fileEmpty",
  pdfOff: "pdfOff",
  imagesOff: "imagesOff",
} as const;
