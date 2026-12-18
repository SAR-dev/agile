import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateProjectLandingAction } from "@/app/actions/preferences";
import { db } from "@/db/index";
import { userSettings } from "@/db/schema/identity";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { getProjectLanding, listPreferences, updateProjectLanding } from "@/lib/preferences/service";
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

const ctxFor = (userId: string): Ctx => ({
  userId,
  memberships: new Map(),
  projectRoles: new Map(),
  restrictedProjects: new Set(),
  systemRole: "user",
});

async function login(user: { id: string }) {
  const { token } = await createSession(user.id);
  state.jar.set(SESSION_COOKIE, token);
}

async function stored(userId: string): Promise<string | undefined> {
  const [row] = await db.select({ landing: userSettings.projectLanding }).from(userSettings).where(eq(userSettings.userId, userId));
  return row?.landing;
}

beforeEach(async () => {
  state.jar.clear();
  await resetTestDb();
});

describe("project landing preference", () => {
  it("defaults to Overview when nothing is stored", async () => {
    const user = await createUser();
    expect(await getProjectLanding(ctxFor(user.id))).toBe("overview");
    expect((await listPreferences(ctxFor(user.id))).projectLanding).toBe("overview");
  });

  it("rejects an unauthenticated caller without writing", async () => {
    const result = await updateProjectLandingAction({ landing: "board" });
    expect(result).toMatchObject({ ok: false, error: { code: "unauthorized" } });
  });

  it("stores the landing for the session user", async () => {
    const user = await createUser();
    await login(user);
    const result = await updateProjectLandingAction({ landing: "board" });
    expect(result).toEqual({ ok: true, data: { landing: "board" } });
    expect(await stored(user.id)).toBe("board");
    expect(await getProjectLanding(ctxFor(user.id))).toBe("board");
  });

  it("only changes the caller's own setting", async () => {
    const alice = await createUser();
    const bob = await createUser();
    await db.insert(userSettings).values({ userId: bob.id, projectLanding: "overview" });
    await login(alice);
    await updateProjectLandingAction({ landing: "board" });
    expect(await stored(alice.id)).toBe("board");
    expect(await stored(bob.id)).toBe("overview");
  });

  it("rejects an unknown value", async () => {
    const user = await createUser();
    await expect(updateProjectLanding(ctxFor(user.id), "kanban" as never)).rejects.toThrow();
    const result = await updateProjectLandingAction({ landing: "kanban" });
    expect(result.ok).toBe(false);
  });
});
