export const CHAT_GROUPS = ["today", "yesterday", "lastWeek", "older"] as const;
export type ChatGroupKey = (typeof CHAT_GROUPS)[number];

/** The calendar day in `timeZone`, as a day number, so clock changes cannot shift it. */
function dayNumber(date: Date, format: Intl.DateTimeFormat): number {
  return Date.parse(`${format.format(date)}T00:00:00Z`) / 86_400_000;
}

/** Splits chats into date groups, keeping their order. Empty groups are left out. */
export function groupChatsByDate<T extends { updatedAt: Date }>(
  chats: readonly T[],
  now: Date,
  timeZone?: string,
): { key: ChatGroupKey; chats: T[] }[] {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const today = dayNumber(now, format);
  const groups: Record<ChatGroupKey, T[]> = { today: [], yesterday: [], lastWeek: [], older: [] };
  for (const chat of chats) {
    const age = today - dayNumber(chat.updatedAt, format);
    // A negative age is a server clock slightly ahead of the browser's.
    const key: ChatGroupKey = age <= 0 ? "today" : age === 1 ? "yesterday" : age < 7 ? "lastWeek" : "older";
    groups[key].push(chat);
  }
  return CHAT_GROUPS.filter((key) => groups[key].length > 0).map((key) => ({ key, chats: groups[key] }));
}

/** NFKC makes full-width and half-width Japanese and Latin text match each other. */
function fold(value: string): string {
  return value.normalize("NFKC").toLowerCase();
}

export function filterChatsByTitle<T extends { title: string }>(chats: readonly T[], query: string): T[] {
  const needle = fold(query.trim());
  return needle ? chats.filter((chat) => fold(chat.title).includes(needle)) : [...chats];
}
