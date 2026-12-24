/** UI colour-theme choices; `system` follows `prefers-color-scheme`. */
export const THEME_CHOICES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEME_CHOICES)[number];
export type ResolvedTheme = "light" | "dark";

/** Non-`__Host-`: readable on plain HTTP local dev, unlike the session cookie. */
export const THEME_COOKIE = "theme";

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEME_CHOICES as readonly string[]).includes(value);
}

/** Light is the shipped default until a user or signed-out visitor chooses otherwise. */
export const DEFAULT_THEME: Theme = "light";
