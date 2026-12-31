import { createPublicKey, createVerify, type KeyObject } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Minimal OpenID Connect client for the instance's single SSO provider
 * (roadmap Phase 12). Hand-rolled on `node:crypto` + `fetch` to avoid a new
 * dependency: discovery, authorization-code exchange, and ID-token signature
 * verification against the provider JWKS (RS256/ES256). All failures surface
 * as `OidcError` so route handlers can answer with one generic redirect.
 */

export class OidcError extends Error {}

export type OidcConfig = { issuer: string; clientId: string; clientSecret: string };

export type OidcClaims = {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
};

type Discovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
};

const FETCH_TIMEOUT_MS = 5000;
const CLOCK_SKEW_SEC = 60;

/** SSO is enabled only when the full provider triple is configured. */
export function oidcConfig(): OidcConfig | null {
  const { OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET } = env;
  if (!OIDC_ISSUER_URL || !OIDC_CLIENT_ID || !OIDC_CLIENT_SECRET) return null;
  return { issuer: OIDC_ISSUER_URL.replace(/\/$/, ""), clientId: OIDC_CLIENT_ID, clientSecret: OIDC_CLIENT_SECRET };
}

export function oidcRedirectUri(): string {
  return `${env.APP_URL.replace(/\/$/, "")}/api/auth/oidc/callback`;
}

let discoveryCache: { at: number; doc: Discovery } | null = null;

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch {
    throw new OidcError("provider unreachable");
  }
  if (!response.ok) throw new OidcError(`provider responded ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new OidcError("provider returned invalid JSON");
  }
}

export async function discoverOidc(config: OidcConfig): Promise<Discovery> {
  if (discoveryCache && Date.now() - discoveryCache.at < 10 * 60 * 1000) return discoveryCache.doc;
  const doc = (await fetchJson(`${config.issuer}/.well-known/openid-configuration`)) as Partial<Discovery>;
  if (
    typeof doc.issuer !== "string" ||
    doc.issuer.replace(/\/$/, "") !== config.issuer ||
    typeof doc.authorization_endpoint !== "string" ||
    typeof doc.token_endpoint !== "string"
  ) {
    throw new OidcError("invalid discovery document");
  }
  const discovery: Discovery = {
    issuer: doc.issuer.replace(/\/$/, ""),
    authorization_endpoint: doc.authorization_endpoint,
    token_endpoint: doc.token_endpoint,
    userinfo_endpoint: typeof doc.userinfo_endpoint === "string" ? doc.userinfo_endpoint : undefined,
    jwks_uri: typeof doc.jwks_uri === "string" ? doc.jwks_uri : undefined,
  };
  discoveryCache = { at: Date.now(), doc: discovery };
  return discovery;
}

export function buildAuthorizationUrl(doc: Discovery, config: OidcConfig, state: string, nonce: string): string {
  const url = new URL(doc.authorization_endpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", oidcRedirectUri());
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  return url.toString();
}

async function exchangeCode(doc: Discovery, config: OidcConfig, code: string): Promise<{ idToken: string; accessToken: string | null }> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: oidcRedirectUri(),
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
  const data = (await fetchJson(doc.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: body.toString(),
  })) as { id_token?: unknown; access_token?: unknown };
  if (typeof data.id_token !== "string" || !data.id_token) throw new OidcError("token response has no id_token");
  return { idToken: data.id_token, accessToken: typeof data.access_token === "string" ? data.access_token : null };
}

const jwkCache = new Map<string, { key: KeyObject; expiresAt: number }>();
const JWKS_TTL_MS = 10 * 60 * 1000;

async function publicKeyFor(doc: Discovery, kid: string | undefined): Promise<KeyObject> {
  const cached = kid ? jwkCache.get(kid) : undefined;
  if (cached && cached.expiresAt > Date.now()) return cached.key;
  if (cached) jwkCache.delete(kid as string);
  if (!doc.jwks_uri) throw new OidcError("provider publishes no JWKS");
  const jwks = (await fetchJson(doc.jwks_uri)) as { keys?: Array<Record<string, unknown>> };
  const keys = Array.isArray(jwks.keys) ? jwks.keys : [];
  const match = kid ? keys.find((key) => key.kid === kid) : keys[0];
  if (!match) throw new OidcError("unknown signing key");
  let key: KeyObject;
  try {
    key = createPublicKey({ key: match as never, format: "jwk" });
  } catch {
    throw new OidcError("invalid signing key");
  }
  if (kid) {
    // Bound the cache: a flood of unknown kids must not grow it without limit.
    if (jwkCache.size >= 32) jwkCache.clear();
    jwkCache.set(kid, { key, expiresAt: Date.now() + JWKS_TTL_MS });
  }
  return key;
}

function base64UrlDecode(segment: string): Buffer {
  return Buffer.from(segment, "base64url");
}

function parseClaims(idToken: string, expectedNonce: string, config: OidcConfig): Record<string, unknown> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new OidcError("malformed id_token");
  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecode(parts[0] as string).toString("utf8")) as Record<string, unknown>;
    claims = JSON.parse(base64UrlDecode(parts[1] as string).toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new OidcError("malformed id_token");
  }
  if (typeof header.alg !== "string" || header.alg === "none") throw new OidcError("unsupported token algorithm");
  const iss = typeof claims.iss === "string" ? claims.iss.replace(/\/$/, "") : "";
  if (iss !== config.issuer) throw new OidcError("issuer mismatch");
  const aud = claims.aud;
  const audiences = Array.isArray(aud) ? aud : [aud];
  if (!audiences.includes(config.clientId)) throw new OidcError("audience mismatch");
  const exp = claims.exp;
  if (typeof exp !== "number" || exp * 1000 < Date.now() - CLOCK_SKEW_SEC * 1000) throw new OidcError("token expired");
  if (typeof claims.nonce !== "string" || claims.nonce !== expectedNonce) throw new OidcError("nonce mismatch");
  if (typeof claims.sub !== "string" || !claims.sub) throw new OidcError("token has no subject");
  return claims;
}

function verifySignature(idToken: string, header: Record<string, unknown>, key: KeyObject): void {
  const parts = idToken.split(".");
  const signingInput = `${parts[0]}.${parts[1]}`;
  const signature = base64UrlDecode(parts[2] as string);
  const algorithm = header.alg === "RS256" ? "RSA-SHA256" : header.alg === "ES256" ? "SHA256" : null;
  if (!algorithm) throw new OidcError("unsupported token algorithm");
  let valid = false;
  try {
    valid = createVerify(algorithm).update(signingInput).verify(key, signature);
  } catch {
    valid = false;
  }
  if (!valid) throw new OidcError("invalid token signature");
}

/** Exchanges the code, verifies the ID token signature + claims, returns identity claims. */
export async function completeOidcLogin(code: string, expectedNonce: string): Promise<OidcClaims> {
  const config = oidcConfig();
  if (!config) throw new OidcError("SSO is not configured");
  const doc = await discoverOidc(config);
  const { idToken, accessToken } = await exchangeCode(doc, config, code);
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new OidcError("malformed id_token");
  let header: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecode(parts[0] as string).toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new OidcError("malformed id_token");
  }
  const key = await publicKeyFor(doc, typeof header.kid === "string" ? header.kid : undefined);
  verifySignature(idToken, header, key);
  const claims = parseClaims(idToken, expectedNonce, config);

  let email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : null;
  let emailVerified = claims.email_verified === true;
  let name = typeof claims.name === "string" ? claims.name : null;
  if (accessToken && doc.userinfo_endpoint && (!email || !emailVerified || !name)) {
    const info = (await fetchJson(doc.userinfo_endpoint, { headers: { authorization: `Bearer ${accessToken}` } })) as Record<
      string,
      unknown
    >;
    if (typeof info.sub === "string" && info.sub !== claims.sub) throw new OidcError("userinfo subject mismatch");
    email = email ?? (typeof info.email === "string" ? info.email.trim().toLowerCase() : null);
    emailVerified = emailVerified || info.email_verified === true;
    name = name ?? (typeof info.name === "string" ? info.name : null);
  }
  return {
    sub: claims.sub as string,
    email,
    emailVerified,
    name,
  };
}
