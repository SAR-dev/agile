import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as imageTest } from "@/app/api/admin/image-test/route";
import { POST as createTokenApi, GET as listTokensApi } from "@/app/api/v1/workspaces/[ws]/tokens/route";
import { db } from "@/db/index";
import { apiTokens } from "@/db/schema/api";
import { createToken, verifyToken } from "@/lib/api/tokens";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import type { Ctx } from "@/lib/permissions/can";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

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

async function signInAs(userId: string) {
  const { token } = await createSession(userId);
  state.jar.clear();
  state.jar.set(SESSION_COOKIE, token);
}

const params = (ws: string) => ({ params: Promise.resolve({ ws }) });

beforeEach(async () => {
  await resetTestDb();
  state.jar.clear();
});

describe("REST tokens collection route", () => {
  it("rejects unauthenticated and API-token callers (management is app-settings only)", async () => {
    const owner = await createUser();
    const workspace = await createWorkspace({ ownerId: owner.id });
    const ownerCtx: Ctx = {
      userId: owner.id,
      memberships: new Map([[workspace.id, "owner"]]),
      projectRoles: new Map(),
      restrictedProjects: new Set(),
      systemRole: "user",
    };
    const read = await createToken(ownerCtx, workspace.id, { name: "reader", scopes: ["read"] });
    const write = await createToken(ownerCtx, workspace.id, { name: "writer", scopes: ["write"] });
    const auth = (plain: string) => ({ authorization: `Bearer ${plain}` });

    expect((await listTokensApi(new Request("http://localhost/api/v1/workspaces/x/tokens"), params(workspace.slug))).status).toBe(401);
    expect(
      (
        await listTokensApi(
          new Request("http://localhost/api/v1/workspaces/x/tokens", { headers: auth(read.plainToken) }),
          params(workspace.slug),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await listTokensApi(
          new Request("http://localhost/api/v1/workspaces/x/tokens", { headers: auth(write.plainToken) }),
          params(workspace.slug),
        )
      ).status,
    ).toBe(403);

    const created = await createTokenApi(
      new Request("http://localhost/api/v1/workspaces/x/tokens", {
        method: "POST",
        headers: { ...auth(write.plainToken), "content-type": "application/json" },
        body: JSON.stringify({ name: "CI", scopes: ["read"] }),
      }),
      params(workspace.slug),
    );
    expect(created.status).toBe(403);
    expect(await db.select().from(apiTokens)).toHaveLength(2);
    expect((await verifyToken(write.plainToken))?.row.id).toBe(write.token.id);
  });
});

describe("admin image test route", () => {
  const formRequest = (policy: string, origin: string | null) => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array([1, 2, 3])], "sample.png", { type: "image/png" }));
    form.set("policy", policy);
    const headers: Record<string, string> = {};
    if (origin) headers.origin = origin;
    return new Request("http://localhost/api/admin/image-test", { method: "POST", headers, body: form });
  };
  const policy = JSON.stringify({
    maxBytes: 10_000_000,
    maxPixels: 40_000_000,
    outputFormat: "webp",
    quality: 80,
    preserveAnimated: false,
    maxFrames: 1,
    thumbnailMaxWidth: 400,
    thumbnailMaxHeight: 400,
  });

  it("rejects bad origin, signed-out, invalid policy and non-admin callers", async () => {
    expect((await imageTest(formRequest(policy, null))).status).toBe(403);

    const user = await createUser();
    const workspace = await createWorkspace({ ownerId: user.id });
    await signInAs(user.id);
    expect((await imageTest(formRequest(policy, "http://localhost:4000"))).status).toBe(403);
    expect((await imageTest(formRequest("not-json", "http://localhost:4000"))).status).toBe(400);
    expect(workspace.id).toBeTruthy();
  });
});
