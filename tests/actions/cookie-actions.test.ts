import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLocaleCookieAction } from "@/app/actions/locale";
import { setThemeCookieAction } from "@/app/actions/theme";
import { localeCookie } from "@/i18n/config";

const state = vi.hoisted(() => ({ jar: new Map<string, string>() }));

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.jar.has(name) ? { name, value: state.jar.get(name) } : undefined),
    set: (name: string, value: string) => state.jar.set(name, value),
    delete: (name: string) => state.jar.delete(name),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

beforeEach(() => {
  state.jar.clear();
});

describe("pre-auth cookie actions", () => {
  it("writes the locale cookie without a session and rejects other locales", async () => {
    const ok = await setLocaleCookieAction({ locale: "ja" });
    expect(ok.ok && ok.data.locale).toBe("ja");
    expect(state.jar.get(localeCookie)).toBe("ja");

    const bad = await setLocaleCookieAction({ locale: "fr" });
    expect(bad.ok).toBe(false);
    expect(state.jar.get(localeCookie)).toBe("ja");
  });

  it("writes the theme cookie and rejects unknown themes", async () => {
    const ok = await setThemeCookieAction({ theme: "dark" });
    expect(ok.ok && ok.data.theme).toBe("dark");
    expect([...state.jar.values()]).toContain("dark");

    const bad = await setThemeCookieAction({ theme: "solarized" });
    expect(bad.ok).toBe(false);
  });
});
