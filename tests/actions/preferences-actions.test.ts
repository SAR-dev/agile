import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  removeAvatarAction,
  rotateFeedTokenAction,
  unlinkOidcAction,
  updateDigestAction,
  updateLocaleAction,
  updateNotificationPreferenceAction,
  updateProfileAction,
  updateProfileDetailsAction,
  updateProjectLandingAction,
  updateThemeAction,
  updateTimezoneAction,
} from "@/app/actions/preferences";
import { db } from "@/db";
import { users } from "@/db/schema";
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
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.set(SESSION_COOKIE, token);
}

describe("preference actions", () => {
  it("requires a session", async () => {
    expect((await updateProfileAction({ name: "Ada", timezone: "UTC" })).ok).toBe(false);
    expect((await updateLocaleAction({ locale: "ja" })).ok).toBe(false);
    expect((await rotateFeedTokenAction()).ok).toBe(false);
  });

  it("updates profile, locale, theme, timezone, digest, landing and preferences", async () => {
    const user = await createUser({ name: "Ada", timezone: "UTC" });
    await signInAs(user.id);

    expect((await updateProfileAction({ name: "Ada Lovelace", timezone: "Asia/Tokyo" })).ok).toBe(true);
    expect((await updateTimezoneAction({ timezone: "Europe/London" })).ok).toBe(true);
    expect((await updateLocaleAction({ locale: "ja" })).ok).toBe(true);
    expect(state.jar.get("NEXT_LOCALE")).toBe("ja");
    expect((await updateLocaleAction({ locale: null })).ok).toBe(true);
    expect(state.jar.has("NEXT_LOCALE")).toBe(false);
    expect((await updateThemeAction({ theme: "dark" })).ok).toBe(true);
    expect((await updateNotificationPreferenceAction({ type: "mentioned", channel: "email", enabled: false })).ok).toBe(true);
    expect((await updateDigestAction({ digest: "daily" })).ok).toBe(true);
    expect((await updateProjectLandingAction({ landing: "board" })).ok).toBe(true);
    expect(
      (
        await updateProfileDetailsAction({
          jobTitle: "Engineer",
          bio: "Builds apps",
          team: "Core",
          location: "Tokyo",
          skills: ["TS"],
          links: [],
        })
      ).ok,
    ).toBe(true);
    expect((await rotateFeedTokenAction()).ok).toBe(true);
    expect((await unlinkOidcAction()).ok).toBe(true);
    expect((await removeAvatarAction()).ok).toBe(true);
    expect((await updateLocaleAction({ locale: "fr" as never })).ok).toBe(false);

    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row?.name).toBe("Ada Lovelace");
  });
});
