/** Limits for saved project chats, shared by the server and the browser. */
export const MAX_CHAT_TITLE_LENGTH = 80;
export const MAX_PINNED_CHATS = 10;
/** Must match the `aiChats` statement in `lib/jobs/cleanup-sql.mjs`. */
export const CHAT_RETENTION_DAYS = 90;
export const MAX_CHAT_FOLDERS = 20;
export const MAX_FOLDER_NAME_LENGTH = 40;

/** One line, trimmed, and cut by character so an emoji is never split. */
function oneLine(value: string, max: number): string {
  return Array.from(value.trim().replace(/\s+/g, " ")).slice(0, max).join("");
}

export function cleanChatTitle(value: string): string {
  return oneLine(value, MAX_CHAT_TITLE_LENGTH);
}

export function cleanFolderName(value: string): string {
  return oneLine(value, MAX_FOLDER_NAME_LENGTH);
}

/** The longest question the server accepts. */
export const MAX_QUESTION_CHARS = 4_000;
