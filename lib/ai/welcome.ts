/** The greeting on an empty chat. Picked in the browser from fixed, translated lines: no model call. */

const TIME_LINES = {
  morning: ["morning1", "morning2", "morning3"],
  afternoon: ["afternoon1", "afternoon2", "afternoon3"],
  evening: ["evening1", "evening2", "evening3"],
  night: ["night1", "night2", "night3"],
} as const;

/** Keyed by `Date.getDay()`. */
const DAY_LINES = {
  0: ["weekend1", "weekend2"],
  1: ["monday1", "monday2"],
  5: ["friday1", "friday2"],
  6: ["weekend1", "weekend2"],
} as const;

const ANY_TIME_LINES = ["anytime1", "anytime2"] as const;
const ONE_ATTACHED_LINES = ["attached1", "attached2", "attached3"] as const;
const MANY_ATTACHED_LINES = ["attachedMany1", "attachedMany2"] as const;

export type WelcomeKey =
  | (typeof TIME_LINES)[keyof typeof TIME_LINES][number]
  | (typeof DAY_LINES)[keyof typeof DAY_LINES][number]
  | (typeof ANY_TIME_LINES)[number]
  | (typeof ONE_ATTACHED_LINES)[number]
  | (typeof MANY_ATTACHED_LINES)[number];

function partOfDay(hour: number): keyof typeof TIME_LINES {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

/** FNV-1a. Chat ids are random, so this is a random pick that stays put for one chat. */
function hash(value: string): number {
  let result = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) result = Math.imul(result ^ value.charCodeAt(i), 0x01000193);
  return result >>> 0;
}

/**
 * `now` is read in the browser's time zone. With something attached, the line is
 * about that; otherwise it follows the time of day and the day of the week.
 */
export function welcomeKey({ now, seed, attached }: { now: Date; seed: string; attached: number }): WelcomeKey {
  const pool: readonly WelcomeKey[] =
    attached === 1
      ? ONE_ATTACHED_LINES
      : attached > 1
        ? MANY_ATTACHED_LINES
        : [...TIME_LINES[partOfDay(now.getHours())], ...(DAY_LINES[now.getDay() as keyof typeof DAY_LINES] ?? []), ...ANY_TIME_LINES];
  return pool[hash(seed) % pool.length] as WelcomeKey;
}
