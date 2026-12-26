/** Limits for files uploaded to a project chat, shared by the server and the browser. */
export const MAX_FILES_PER_QUESTION = 3;
export const MAX_FILES_PER_CHAT = 10;
export const MAX_CHAT_FILE_BYTES = 1024 * 1024;
/** Characters of file text sent with one question, on top of the project context. */
export const CHAT_FILE_TEXT_CAP = 20_000;

export const CHAT_FILE_TYPES: Record<string, string> = {
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  log: "text/plain",
};

export const CHAT_FILE_ACCEPT = Object.keys(CHAT_FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

export type ChatFileView = { id: string; name: string; sizeBytes: number };

export type ChatFileProblem = "type" | "size" | "empty";

export function chatFileType(filename: string): string | undefined {
  const dot = filename.lastIndexOf(".");
  const ext = dot < 0 ? "" : filename.slice(dot + 1).toLowerCase();
  return Object.hasOwn(CHAT_FILE_TYPES, ext) ? CHAT_FILE_TYPES[ext] : undefined;
}

export function chatFileProblem(filename: string, sizeBytes: number): ChatFileProblem | null {
  if (!chatFileType(filename)) return "type";
  if (sizeBytes <= 0) return "empty";
  return sizeBytes > MAX_CHAT_FILE_BYTES ? "size" : null;
}
