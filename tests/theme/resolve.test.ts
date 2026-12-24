import { describe, expect, it, vi } from "vitest";
import { DEFAULT_THEME, isTheme, THEME_COOKIE } from "@/lib/theme";

const state = vi.hoisted(() => ({ jar: new Map(), session: null as { userId: string } | null }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
  }),
}));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => state.session }));
vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { userSettings, users } from "@/db/schema/identity";
import { resolveTheme, setThemeCookie, syncThemeCookieForUser } from "@/lib/theme/server";

describe("theme resolution", () => {
  it("validates the three choices and defaults to light", () => {
    expect(isTheme("light")).toBe(true);
    expect(isTheme("dark")).toBe(true);
    expect(isTheme("system")).toBe(true);
    expect(isTheme("sepia")).toBe(false);
    expect(DEFAULT_THEME).toBe("light");
  });

  it("uses the theme cookie for signed-out visitors and stores it on change", async () => {
    state.session = null;
    state.jar.clear();
    expect(await resolveTheme()).toBe("light");
    await setThemeCookie("dark");
    expect(state.jar.get(THEME_COOKIE)).toBe("dark");
    expect(await resolveTheme()).toBe("dark");
  });

  it("prefers the stored user setting over the cookie and mirrors it at sign-in", async () => {
    state.jar.clear();
    state.jar.set(THEME_COOKIE, "light");
    const [user] = await db
      .insert(users)
      .values({ email: `theme-${Date.now()}@example.test`, name: "Theme User" })
      .returning();
    if (!user) throw new Error("Could not create user");
    await db.insert(userSettings).values({ userId: user.id, theme: "system" });
    state.session = { userId: user.id };

    expect(await resolveTheme()).toBe("system");
    await syncThemeCookieForUser(user.id);
    expect(state.jar.get(THEME_COOKIE)).toBe("system");

    await db.update(userSettings).set({ theme: "dark" }).where(eq(userSettings.userId, user.id));
    expect(await resolveTheme()).toBe("dark");
  });
});
