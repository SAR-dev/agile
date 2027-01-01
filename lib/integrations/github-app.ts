import { createSign } from "node:crypto";
import { env, githubAppPrivateKey } from "@/lib/env";
import { type GitHttpClient, GitUpstreamError, requireOk } from "./http";

function base64Url(value: string | Buffer): string {
  const buffer = typeof value === "string" ? Buffer.from(value, "utf8") : value;
  return buffer.toString("base64url");
}

/**
 * Signs a GitHub App JWT (RS256) for installation-token exchange. Pure given
 * the key, so tests can mint one with a throwaway keypair and verify it.
 */
export function signGithubAppJwt(appId: string, privateKeyPem: string, nowSeconds: number): string {
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64Url(JSON.stringify({ iat: nowSeconds - 60, exp: nowSeconds + 9 * 60, iss: appId }));
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = signer.sign(privateKeyPem);
  return `${signingInput}.${base64Url(signature)}`;
}

const tokenCache = new Map<string, { token: string; expiresAtMs: number }>();

/**
 * Exchanges the server-wide GitHub App credentials for an installation
 * access token (cached until shortly before its provider-set expiry).
 * `now` is injectable for tests; the private key comes from the env so a
 * workspace can never supply its own App credentials.
 */
export async function githubInstallationToken(
  input: { connectionId: string; installationId: string; baseUrl: string },
  http: GitHttpClient,
  options: { appId?: string; privateKeyPem?: string; now?: Date } = {},
): Promise<string> {
  const now = options.now ?? new Date();
  const cached = tokenCache.get(input.connectionId);
  if (cached && cached.expiresAtMs > now.getTime() + 60_000) return cached.token;

  const appId = options.appId ?? env.GITHUB_APP_ID;
  const privateKeyPem = options.privateKeyPem ?? githubAppPrivateKey;
  if (!appId || !privateKeyPem) {
    throw new GitUpstreamError("GitHub App is not configured on this server (GITHUB_APP_ID / GITHUB_APP_PRIVATE_KEY)", "appNotConfigured");
  }
  let jwt: string;
  try {
    jwt = signGithubAppJwt(appId, privateKeyPem, Math.floor(now.getTime() / 1000));
  } catch {
    throw new GitUpstreamError("GitHub App private key is invalid", "appKeyInvalid");
  }
  const response = await http({
    method: "POST",
    url: `${input.baseUrl.replace(/\/+$/, "")}/app/installations/${encodeURIComponent(input.installationId)}/access_tokens`,
    headers: { authorization: `Bearer ${jwt}`, accept: "application/vnd.github+json" },
    body: "{}",
  });
  const body = requireOk(response, "GitHub installation token request");
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const token = typeof record.token === "string" ? record.token : null;
  if (!token) throw new GitUpstreamError("GitHub did not return an installation token", "badResponse", response.status);
  const expires = typeof record.expires_at === "string" ? Date.parse(record.expires_at) : Number.NaN;
  tokenCache.set(input.connectionId, { token, expiresAtMs: Number.isNaN(expires) ? now.getTime() + 30 * 60_000 : expires });
  return token;
}

/** Test hook: drops cached installation tokens. */
export function clearGithubTokenCache(): void {
  tokenCache.clear();
}
