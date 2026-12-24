import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { getSession } from "@/lib/auth/session";
import { DEFAULT_THEME, isTheme, THEME_COOKIE, type Theme } from "../theme";

/**
 * Stored user preference wins once signed in; signed-out pages use the cookie.
 * Cached per request so the root layout and generateViewport share one lookup.
 */
export const resolveTheme = cache(async (): Promise<Theme> => {
  const session = await getSession();
  if (session) {
    const [row] = await db.select({ theme: userSettings.theme }).from(userSettings).where(eq(userSettings.userId, session.userId)).limit(1);
    return row?.theme ?? DEFAULT_THEME;
  }
  const raw = (await cookies()).get(THEME_COOKIE)?.value;
  return isTheme(raw) ? raw : DEFAULT_THEME;
});

/** Called from Server Actions and Route Handlers only (where cookies can be set). */
export async function setThemeCookie(theme: Theme): Promise<void> {
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
}

/** Mirrors the stored preference into the cookie at every sign-in to avoid a first-paint flash. */
export async function syncThemeCookieForUser(userId: string): Promise<void> {
  const [row] = await db.select({ theme: userSettings.theme }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  await setThemeCookie(row?.theme ?? DEFAULT_THEME);
}
