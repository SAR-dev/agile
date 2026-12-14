/**
 * Emoji reactions offered in pickers. The shared defaults apply to projects
 * that were never configured and to wiki page reactions (spaces are
 * workspace-owned, so there is no per-project set there); a project's own
 * set is configured by system admins in project settings.
 */
export const DEFAULT_REACTION_EMOJIS = ["👍", "🎉", "❤️", "👀", "🚀"] as const;

/** Curated palette the settings editor offers; the defaults come first. */
export const REACTION_EMOJI_PALETTE = [
  "👍",
  "🎉",
  "❤️",
  "👀",
  "🚀",
  "🔥",
  "👏",
  "🙏",
  "😂",
  "😮",
  "😢",
  "😡",
  "🤔",
  "👌",
  "💯",
  "✨",
  "⚡",
  "🎯",
  "💡",
  "✅",
  "⭐",
  "🥳",
  "🫡",
  "❄️",
] as const;

export const MAX_REACTION_EMOJIS = 12;

/** Stored value → picker list: strings only, de-duplicated, defaults when empty. */
export function normalizeReactionEmojis(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_REACTION_EMOJIS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string" || entry === "" || seen.has(entry)) continue;
    seen.add(entry);
    out.push(entry);
  }
  return out.length > 0 ? out : [...DEFAULT_REACTION_EMOJIS];
}
