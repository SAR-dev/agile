import { createPrivateKey, createPublicKey, createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const issuer = "https://idp.example.test";
const clientId = "agile-client";
const clientSecret = "agile-secret";
const nonce = "test-nonce";
const nowSec = () => Math.floor(Date.now() / 1000);
const b64 = (value: object | string) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

type Loaded = typeof import("@/lib/auth/oidc");

async function load(): Promise<Loaded> {
  vi.resetModules();
  return import("@/lib/auth/oidc");
}

function token(header: object, claims: object, key: KeyObject | string, algorithm: "RSA-SHA256" | "SHA256") {
  const privateKey = typeof key === "string" ? createPrivateKey(key) : key;
  const input = `${b64(header)}.${b64(claims)}`;
  const sig = createSign(algorithm).update(input).sign(privateKey).toString("base64url");
  return `${input}.${sig}`;
}

function jwkFor(key: KeyObject, kid: string, alg: string) {
  return { ...key.export({ format: "jwk" }), kid, alg, use: "sig" };
}

function response(body: unknown, status = 200) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

let rsa: { privateKey: string; publicKey: KeyObject };
let ec: { privateKey: string; publicKey: KeyObject };
let discovery: Record<string, unknown>;
let jwks: Record<string, unknown>;
let tokenBody: Record<string, unknown>;
let userinfoBody: Record<string, unknown>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  vi.stubEnv("OIDC_ISSUER_URL", `${issuer}/`);
  vi.stubEnv("OIDC_CLIENT_ID", clientId);
  vi.stubEnv("OIDC_CLIENT_SECRET", clientSecret);
  vi.stubEnv("APP_URL", "https://agile.example.test/");
  const rsaPair = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const ecPair = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  rsa = { privateKey: rsaPair.privateKey, publicKey: createPublicKey(rsaPair.publicKey) };
  ec = { privateKey: ecPair.privateKey, publicKey: createPublicKey(ecPair.publicKey) };
  discovery = {
    issuer: `${issuer}/`,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/jwks`,
    userinfo_endpoint: `${issuer}/userinfo`,
  };
  jwks = { keys: [jwkFor(rsa.publicKey, "k1", "RS256")] };
  tokenBody = {};
  userinfoBody = {};
  fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const href = String(url);
    if (href.endsWith("/.well-known/openid-configuration")) return response(discovery);
    if (href === `${issuer}/token`) return response({ ...tokenBody });
    if (href === `${issuer}/jwks`) return response(jwks);
    if (href === `${issuer}/userinfo`) return response(userinfoBody);
    return response("not found", 404);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function validClaims(overrides: Record<string, unknown> = {}) {
  return {
    iss: `${issuer}/`,
    aud: clientId,
    exp: nowSec() + 300,
    nonce,
    sub: "user-1",
    email: "Mixed@Example.Test",
    email_verified: true,
    name: "Mixed User",
    ...overrides,
  };
}

describe("oidcConfig and redirect URI", () => {
  it("reports SSO as unconfigured unless all three env values are set", async () => {
    const mod = await load();
    expect(mod.oidcConfig()).toEqual({ issuer, clientId, clientSecret });
    expect(mod.oidcRedirectUri()).toBe("https://agile.example.test/api/auth/oidc/callback");
    vi.stubEnv("OIDC_ISSUER_URL", undefined);
    expect((await load()).oidcConfig()).toBeNull();
    vi.stubEnv("OIDC_ISSUER_URL", issuer);
    vi.stubEnv("OIDC_CLIENT_ID", undefined);
    expect((await load()).oidcConfig()).toBeNull();
    vi.stubEnv("OIDC_CLIENT_ID", clientId);
    vi.stubEnv("OIDC_CLIENT_SECRET", undefined);
    expect((await load()).oidcConfig()).toBeNull();
  });

  it("builds the authorization URL with state and nonce", async () => {
    const mod = await load();
    const doc = await mod.discoverOidc(mod.oidcConfig()!);
    const url = new URL(mod.buildAuthorizationUrl(doc, mod.oidcConfig()!, "state-1", nonce));
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe(clientId);
    expect(url.searchParams.get("state")).toBe("state-1");
    expect(url.searchParams.get("nonce")).toBe(nonce);
    expect(url.searchParams.get("redirect_uri")).toBe("https://agile.example.test/api/auth/oidc/callback");
  });
});

describe("completeOidcLogin", () => {
  it("surfaces provider transport, HTTP and JSON failures as OidcError", async () => {
    const mod = await load();
    fetchMock.mockRejectedValueOnce(new Error("down"));
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("provider unreachable");

    discovery = { ...discovery, issuer: "https://other.test" };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("invalid discovery document");
    discovery = { ...discovery, issuer };

    fetchMock.mockImplementationOnce(() => response({}, 503));
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("provider responded 503");

    fetchMock.mockImplementationOnce(() => response("not-json"));
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("provider returned invalid JSON");
  });

  it("rejects invalid discovery documents and accepts a trailing-slash issuer with minimal endpoints", async () => {
    const mod = await load();
    delete discovery.authorization_endpoint;
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("invalid discovery document");
    discovery.authorization_endpoint = `${issuer}/authorize`;
    delete discovery.token_endpoint;
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("invalid discovery document");

    discovery = { issuer: `${issuer}/`, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token` };
    tokenBody = { id_token: token({ alg: "RS256", kid: "k1" }, validClaims(), rsa.privateKey, "RSA-SHA256") };
    fetchMock.mockClear();
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("provider publishes no JWKS");
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("openid-configuration"))).toHaveLength(1);
  });

  it("rejects token responses without a usable id_token and tolerates a missing access_token", async () => {
    const mod = await load();
    tokenBody = {};
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("token response has no id_token");
    tokenBody = { id_token: "" };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("token response has no id_token");

    tokenBody = { id_token: token({ alg: "RS256", kid: "k1" }, validClaims(), rsa.privateKey, "RSA-SHA256") };
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1", email: "mixed@example.test" });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("userinfo"))).toBe(false);
  });

  it("rejects malformed id_tokens and unusable JWKs", async () => {
    const mod = await load();
    tokenBody = { id_token: "a.b" };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("malformed id_token");
    tokenBody = { id_token: `${b64("{bad")}.${b64({})}.sig` };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("malformed id_token");

    jwks = { keys: "bad" };
    tokenBody = { id_token: token({ alg: "RS256", kid: "missing" }, validClaims(), rsa.privateKey, "RSA-SHA256") };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("unknown signing key");

    jwks = { keys: [{ kty: "RSA", kid: "k1" }] };
    tokenBody = { id_token: token({ alg: "RS256", kid: "k1" }, validClaims(), rsa.privateKey, "RSA-SHA256") };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("invalid signing key");

    jwks = { keys: [jwkFor(rsa.publicKey, "k1", "RS256")] };
    tokenBody = { id_token: token({ alg: "RS256" }, validClaims(), rsa.privateKey, "RSA-SHA256") };
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1" });
  });

  it("rejects bad claims: issuer, audience array, expiry, nonce and subject", async () => {
    const mod = await load();
    const sign = (claims: object, header: object = { alg: "RS256", kid: "k1" }) => token(header, claims, rsa.privateKey, "RSA-SHA256");
    tokenBody = { id_token: sign(validClaims({ iss: "https://evil.test" })) };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("issuer mismatch");

    tokenBody = { id_token: sign(validClaims({ aud: ["other"] })) };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("audience mismatch");
    tokenBody = { id_token: sign(validClaims({ aud: ["other", clientId] })) };
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1" });

    tokenBody = { id_token: sign(validClaims({ exp: nowSec() - 120 })) };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("token expired");
    tokenBody = { id_token: sign(validClaims({ nonce: "wrong" })) };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("nonce mismatch");
    tokenBody = { id_token: sign(validClaims({ sub: "" })) };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("token has no subject");
    tokenBody = { id_token: sign(validClaims(), { alg: "none", kid: "k1" }) };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("unsupported token algorithm");
  });

  it("verifies ES256 tokens and rejects an altered signature", async () => {
    const mod = await load();
    jwks = { keys: [jwkFor(ec.publicKey, "ec1", "ES256")] };
    const idToken = token({ alg: "ES256", kid: "ec1" }, validClaims(), ec.privateKey, "SHA256");
    tokenBody = { id_token: idToken };
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1" });

    const parts = idToken.split(".");
    tokenBody = { id_token: `${parts[0]}.${parts[1]}.${b64("tampered-signature-bytes")}` };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("invalid token signature");
  });

  it("fills missing claims from userinfo and rejects a subject mismatch", async () => {
    const mod = await load();
    tokenBody = {
      id_token: token(
        { alg: "RS256", kid: "k1" },
        validClaims({ email: undefined, email_verified: false, name: undefined }),
        rsa.privateKey,
        "RSA-SHA256",
      ),
      access_token: "at-1",
    };
    userinfoBody = { sub: "user-1", email: " Mixed@Example.Test ", email_verified: true, name: "From Userinfo" };
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({
      email: "mixed@example.test",
      emailVerified: true,
      name: "From Userinfo",
    });
    userinfoBody = { sub: "other-user", email: "x@example.test" };
    await expect(mod.completeOidcLogin("code", nonce)).rejects.toThrow("userinfo subject mismatch");
  });

  it("expires cached JWKS keys and bounds the cache under a kid flood", async () => {
    const mod = await load();
    vi.useFakeTimers();
    const farFuture = () => Math.floor(Date.now() / 1000) + 86_400;
    tokenBody = { id_token: token({ alg: "RS256", kid: "k1" }, validClaims({ exp: farFuture() }), rsa.privateKey, "RSA-SHA256") };
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1" });
    const jwksCallsBefore = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/jwks")).length;

    vi.advanceTimersByTime(11 * 60 * 1000);
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1" });
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/jwks")).length).toBe(jwksCallsBefore + 1);

    vi.useRealTimers();
    const manyKeys = Array.from({ length: 34 }, (_, i) => jwkFor(rsa.publicKey, `kid-${i}`, "RS256"));
    jwks = { keys: manyKeys };
    for (let i = 0; i < 33; i++) {
      tokenBody = { id_token: token({ alg: "RS256", kid: `kid-${i}` }, validClaims({ exp: farFuture() }), rsa.privateKey, "RSA-SHA256") };
      await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1" });
    }
    tokenBody = { id_token: token({ alg: "RS256", kid: "kid-33" }, validClaims({ exp: farFuture() }), rsa.privateKey, "RSA-SHA256") };
    await expect(mod.completeOidcLogin("code", nonce)).resolves.toMatchObject({ sub: "user-1" });
  });
});
