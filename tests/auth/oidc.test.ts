import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { sessions, users } from "@/db/schema/identity";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";
import { resetTestDb } from "../factories/test-db";
import { createUser } from "../factories/workspaces";

const state = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  nonce: "",
  claims: null as Record<string, unknown> | null,
  tamper: false,
  userinfo: null as Record<string, unknown> | null,
}));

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
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      OIDC_ISSUER_URL: "https://idp.example.test",
      OIDC_CLIENT_ID: "agile-test",
      OIDC_CLIENT_SECRET: "test-secret",
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = { ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>), kid: "test-key", use: "sig", alg: "RS256" };

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function signIdToken(payload: Record<string, unknown>): string {
  const header = b64url(JSON.stringify({ alg: "RS256", kid: "test-key", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const signingInput = `${header}.${body}`;
  const signature = createSign("RSA-SHA256")
    .update(signingInput)
    .sign(privateKey as KeyObject);
  const encoded = state.tamper ? `${signature.toString("base64url").slice(0, -3)}AAA` : signature.toString("base64url");
  return `${signingInput}.${encoded}`;
}

function defaultClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    iss: "https://idp.example.test",
    aud: "agile-test",
    sub: "subject-1",
    exp: Math.floor(Date.now() / 1000) + 600,
    nonce: state.nonce,
    email: "sso.user@example.test",
    email_verified: true,
    name: "SSO User",
    ...overrides,
  };
}

function installFetchStub() {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.endsWith("/.well-known/openid-configuration")) {
      return Response.json({
        issuer: "https://idp.example.test",
        authorization_endpoint: "https://idp.example.test/authorize",
        token_endpoint: "https://idp.example.test/token",
        userinfo_endpoint: "https://idp.example.test/userinfo",
        jwks_uri: "https://idp.example.test/jwks",
      });
    }
    if (url.endsWith("/jwks")) return Response.json({ keys: [publicJwk] });
    if (url.endsWith("/token")) {
      return Response.json({ id_token: signIdToken(state.claims ?? defaultClaims()), access_token: "at-123" });
    }
    if (url.endsWith("/userinfo")) return Response.json(state.userinfo ?? {});
    void init;
    return new Response("not found", { status: 404 });
  });
}

function jarFromResponse(response: Response) {
  for (const entry of response.headers.getSetCookie()) {
    const [pair] = entry.split(";");
    const separator = pair?.indexOf("=");
    if (pair && separator !== undefined && separator > 0) state.jar.set(pair.slice(0, separator).trim(), pair.slice(separator + 1));
  }
}

async function startLogin(link = false): Promise<{ state: string; location: string }> {
  const { GET } = await import("@/app/api/auth/oidc/login/route");
  const response = await GET(new Request(`http://localhost:4000/api/auth/oidc/login${link ? "?link=1" : ""}`));
  jarFromResponse(response);
  const location = response.headers.get("location") ?? "";
  const params = new URL(location).searchParams;
  state.nonce = params.get("nonce") ?? "";
  return { state: params.get("state") ?? "", location };
}

async function finishLogin(stateParam: string): Promise<Response> {
  const { GET } = await import("@/app/api/auth/oidc/callback/route");
  const response = await GET(new Request(`http://localhost:4000/api/auth/oidc/callback?code=abc&state=${stateParam}`));
  jarFromResponse(response);
  return response;
}

beforeEach(async () => {
  state.jar.clear();
  state.nonce = "";
  state.claims = null;
  state.tamper = false;
  state.userinfo = null;
  installFetchStub();
  await resetTestDb();
});

describe("OIDC login", () => {
  it("provisions a membership-less user on first sign-in and reuses it after", async () => {
    const { state: s } = await startLogin();
    state.claims = defaultClaims();
    const response = await finishLogin(s);
    expect(response.headers.get("location")).toContain("/w");
    expect(state.jar.has(SESSION_COOKIE)).toBe(true);

    const [user] = await db.select().from(users).where(eq(users.email, "sso.user@example.test"));
    expect(user?.oidcSubject).toBe("subject-1");
    expect(user?.name).toBe("SSO User");
    const userSessions = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, user?.id ?? ""));
    expect(userSessions).toHaveLength(1);
    expect(userSessions[0]?.mfaPending).toBe(false);
  });

  it("links by verified email to an existing account and honours TOTP pending", async () => {
    const existing = await createUser({ email: "sso.user@example.test", name: "Existing" });
    await db.update(users).set({ totpEnabled: true }).where(eq(users.id, existing.id));
    const { state: s } = await startLogin();
    state.claims = defaultClaims();
    const response = await finishLogin(s);
    expect(response.headers.get("location")).toContain("/login/2fa");

    const [user] = await db.select().from(users).where(eq(users.id, existing.id));
    expect(user?.oidcSubject).toBe("subject-1");
    const userSessions = await db.select().from(sessions).where(eq(sessions.userId, existing.id));
    expect(userSessions[0]?.mfaPending).toBe(true);
  });

  it("rejects wrong state and tampered or expired tokens without a session", async () => {
    const { state: s } = await startLogin();
    state.claims = defaultClaims();
    const wrong = await finishLogin("not-the-state");
    expect(wrong.headers.get("location")).toContain("/login?error=oidc_failed");
    expect(state.jar.has(SESSION_COOKIE)).toBe(false);

    state.tamper = true;
    const second = await startLogin();
    state.claims = defaultClaims();
    const tampered = await finishLogin(second.state);
    expect(tampered.headers.get("location")).toContain("/login?error=oidc_failed");

    state.tamper = false;
    const third = await startLogin();
    state.claims = defaultClaims({ exp: Math.floor(Date.now() / 1000) - 3600 });
    const expired = await finishLogin(third.state);
    expect(expired.headers.get("location")).toContain("/login?error=oidc_failed");

    expect(await db.select().from(users)).toHaveLength(0);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("rejects deactivated users and unverified emails", async () => {
    const existing = await createUser({ email: "sso.user@example.test" });
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, existing.id));
    const { state: s } = await startLogin();
    state.claims = defaultClaims();
    const response = await finishLogin(s);
    expect(response.headers.get("location")).toContain("/login?error=oidc_failed");

    const unverified = await createUser({ email: "other@example.test" });
    void unverified;
    const second = await startLogin();
    state.claims = defaultClaims({ email: "fresh@example.test", email_verified: false, sub: "subject-2" });
    state.userinfo = { sub: "subject-2", email: "fresh@example.test", email_verified: false };
    const rejected = await finishLogin(second.state);
    expect(rejected.headers.get("location")).toContain("/login?error=oidc_failed");
  });
});

describe("OIDC account linking", () => {
  it("links the provider identity to the signed-in account and unlinks again", async () => {
    const { unlinkOidcAction } = await import("@/app/actions/preferences");
    const me = await createUser({ email: "sso.user@example.test", name: "Me" });
    const { token } = await createSession(me.id, {});
    state.jar.set(SESSION_COOKIE, token);

    const { state: s } = await startLogin(true);
    state.claims = defaultClaims();
    const response = await finishLogin(s);
    expect(response.headers.get("location")).toContain("/account/security");
    let [me2] = await db.select().from(users).where(eq(users.id, me.id));
    expect(me2?.oidcSubject).toBe("subject-1");

    const unlinked = await unlinkOidcAction();
    expect(unlinked).toMatchObject({ ok: true });
    [me2] = await db.select().from(users).where(eq(users.id, me.id));
    expect(me2?.oidcSubject).toBeNull();
  });

  it("refuses to link when the provider email differs from the account email", async () => {
    const me = await createUser({ email: "mine@example.test" });
    const { token } = await createSession(me.id, {});
    state.jar.set(SESSION_COOKIE, token);

    const { state: s } = await startLogin(true);
    state.claims = defaultClaims();
    const response = await finishLogin(s);
    expect(response.headers.get("location")).toContain("/account/security?error=oidc_failed");
    const [row] = await db.select().from(users).where(eq(users.id, me.id));
    expect(row?.oidcSubject).toBeNull();
  });
});
