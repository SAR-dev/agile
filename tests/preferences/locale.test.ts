import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateLocaleAction } from "@/app/actions/preferences";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { localeCookie } from "@/i18n/config";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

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

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function storedLocale(userId: string): Promise<string | null | undefined> {
  const [row] = await db.select({ locale: userSettings.locale }).from(userSettings).where(eq(userSettings.userId, userId));
  return row ? row.locale : undefined;
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("locale preference", () => {
  it("rejects an unauthenticated caller without writing", async () => {
    const result = await updateLocaleAction({ locale: "ja" });
    expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
    expect(state.jar.has(localeCookie)).toBe(false);
  });

  it("stores the locale for the session user and mirrors it to the cookie", async () => {
    const user = await createUser();
    await login(user);
    const result = await updateLocaleAction({ locale: "ja" });
    expect(result).toEqual({ ok: true, data: { locale: "ja" } });
    expect(await storedLocale(user.id)).toBe("ja");
    expect(state.jar.get(localeCookie)).toBe("ja");
  });

  it("only changes the caller's own setting", async () => {
    const alice = await createUser();
    const bob = await createUser();
    await db.insert(userSettings).values({ userId: bob.id, locale: "en" });
    await login(alice);
    expect((await updateLocaleAction({ locale: "ja" })).ok).toBe(true);
    expect(await storedLocale(alice.id)).toBe("ja");
    expect(await storedLocale(bob.id)).toBe("en");
  });

  it("rejects an unsupported locale without writing", async () => {
    const user = await createUser();
    await login(user);
    const result = await updateLocaleAction({ locale: "fr" });
    expect(result).toMatchObject({ ok: false, error: { code: "validation" } });
    expect(await storedLocale(user.id)).toBeUndefined();
    expect(state.jar.has(localeCookie)).toBe(false);
  });

  it("treats null as follow the browser and clears the cookie", async () => {
    const user = await createUser();
    await login(user);
    expect((await updateLocaleAction({ locale: "ja" })).ok).toBe(true);
    const result = await updateLocaleAction({ locale: null });
    expect(result).toEqual({ ok: true, data: { locale: null } });
    expect(await storedLocale(user.id)).toBeNull();
    expect(state.jar.has(localeCookie)).toBe(false);
  });
});
