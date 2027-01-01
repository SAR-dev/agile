import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as diagramsConfig } from "@/app/api/diagrams/config/route";
import { GET as notificationStream } from "@/app/api/notifications/stream/route";
import { GET as avatarGet } from "@/app/api/users/[userId]/avatar/route";
import { GET as workspaceIconGet } from "@/app/api/workspaces/[id]/icon/route";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

const state = vi.hoisted(() => ({ jar: new Map<string, string>(), listener: null as null | ((event: unknown) => void) }));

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
vi.mock("@/lib/notifications/realtime", () => ({
  ensureNotificationListener: async () => undefined,
  subscribeNotifications: (_userId: string, listener: (event: unknown) => void) => {
    state.listener = listener;
    return () => {
      state.listener = null;
    };
  },
}));
vi.mock("@/lib/profile/avatar-service", () => ({
  readAvatar: async (_ctx: unknown, _userId: string, etag: string | null) =>
    etag === '"avatar"'
      ? { etag: '"avatar"', body: null, contentType: "image/png" }
      : { etag: '"avatar"', body: Buffer.from("png"), contentType: "image/png" },
}));
vi.mock("@/lib/workspaces/icon-service", () => ({
  readWorkspaceIcon: async (_ctx: unknown, _id: string, etag: string | null) =>
    etag === '"icon"'
      ? { etag: '"icon"', body: null, contentType: "image/png" }
      : { etag: '"icon"', body: Buffer.from("icon"), contentType: "image/png" },
}));

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
  state.listener = null;
});

describe("session-gated config and file routes", () => {
  it("returns diagrams config only to signed-in users", async () => {
    expect((await diagramsConfig()).status).toBe(401);
    const user = await createUser();
    await signInAs(user.id);
    const ok = await diagramsConfig();
    expect(ok.status).toBe(200);
    expect(await ok.json()).toHaveProperty("url");
  });

  it("serves avatars and workspace icons with ETag revalidation, and 404 for bad ids", async () => {
    const user = await createUser();
    const workspace = await createWorkspace({ ownerId: user.id });
    expect(
      (await avatarGet(new Request("http://localhost/api/users/x/avatar"), { params: Promise.resolve({ userId: user.id }) })).status,
    ).toBe(401);

    await signInAs(user.id);
    const bad = await avatarGet(new Request("http://localhost/api/users/nope/avatar"), { params: Promise.resolve({ userId: "nope" }) });
    expect(bad.status).toBe(404);

    const avatar = await avatarGet(new Request("http://localhost/api/users/1/avatar"), { params: Promise.resolve({ userId: user.id }) });
    expect(avatar.status).toBe(200);
    expect(avatar.headers.get("etag")).toBe('"avatar"');
    const cached = await avatarGet(new Request("http://localhost/api/users/1/avatar", { headers: { "if-none-match": '"avatar"' } }), {
      params: Promise.resolve({ userId: user.id }),
    });
    expect(cached.status).toBe(304);

    const icon = await workspaceIconGet(new Request("http://localhost/api/workspaces/x/icon"), {
      params: Promise.resolve({ id: workspace.id }),
    });
    expect(icon.status).toBe(200);
    const iconCached = await workspaceIconGet(
      new Request("http://localhost/api/workspaces/x/icon", { headers: { "if-none-match": '"icon"' } }),
      { params: Promise.resolve({ id: workspace.id }) },
    );
    expect(iconCached.status).toBe(304);
    expect(
      (await workspaceIconGet(new Request("http://localhost/api/workspaces/x/icon"), { params: Promise.resolve({ id: "nope" }) })).status,
    ).toBe(404);
  });

  it("streams notification pings to a signed-in user and refuses signed-out callers", async () => {
    expect((await notificationStream(new Request("http://localhost/api/notifications/stream"))).status).toBe(401);
    const user = await createUser();
    await signInAs(user.id);
    const controller = new AbortController();
    const response = await notificationStream(new Request("http://localhost/api/notifications/stream", { signal: controller.signal }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const reader = response.body?.getReader();
    const first = await reader?.read();
    expect(new TextDecoder().decode(first?.value)).toContain(": connected");
    state.listener?.({ type: "notification" });
    const second = await reader?.read();
    expect(new TextDecoder().decode(second?.value)).toContain("event: notification");
    controller.abort();
    await reader?.cancel().catch(() => undefined);
    expect(state.listener).toBeNull();
  });
});
