import { createSign, createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { parseGitlabPrivateHosts, pemFromEnv } from "@/lib/env";
import { clearGithubTokenCache, githubInstallationToken, signGithubAppJwt } from "@/lib/integrations/github-app";
import type { GitHttpClient } from "@/lib/integrations/http";
import { isAllowlistedPrivateHost, validateGitBaseUrl } from "@/lib/integrations/http";

vi.mock("@/lib/webhooks/url-guard", () => ({
  validateWebhookUrl: async (url: string, allowPrivateNetwork: boolean) => {
    (globalThis as { __gitGuardCalls?: boolean[] }).__gitGuardCalls = [
      ...(((globalThis as { __gitGuardCalls?: boolean[] }).__gitGuardCalls ?? []) as boolean[]),
      allowPrivateNetwork,
    ];
    return { url, hostname: new URL(url).hostname, address: "93.184.216.34", family: 4 };
  },
}));

describe("GitHub App credentials", () => {
  it("signs a verifiable RS256 JWT", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const jwt = signGithubAppJwt("12345", pem, 1_700_000_000);
    const [header, payload, signature] = jwt.split(".") as [string, string, string];
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as Record<string, unknown>;
    expect(claims.iss).toBe("12345");
    expect((claims.exp as number) - (claims.iat as number)).toBe(600);
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${header}.${payload}`);
    expect(verifier.verify(publicKey, Buffer.from(signature, "base64url"))).toBe(true);
    // A signature made by an unrelated signer must not verify.
    const other = createSign("RSA-SHA256");
    other.update(`${header}.${payload}`);
    expect(other.sign(generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey).equals(Buffer.from(signature, "base64url"))).toBe(
      false,
    );
  });

  it("exchanges and caches installation tokens; unconfigured App fails clearly", async () => {
    clearGithubTokenCache();
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    let hits = 0;
    const http: GitHttpClient = async (request) => {
      hits += 1;
      expect(request.method).toBe("POST");
      expect(request.url).toContain("/app/installations/99/access_tokens");
      expect(request.headers?.authorization).toMatch(/^Bearer eyJ/);
      return { status: 201, headers: {}, text: "", json: { token: "ghs_test", expires_at: "2999-01-01T00:00:00Z" } };
    };
    const input = { connectionId: "c1", installationId: "99", baseUrl: "https://api.github.com" };
    await expect(githubInstallationToken(input, http, { appId: "7", privateKeyPem: pem })).resolves.toBe("ghs_test");
    await expect(githubInstallationToken(input, http, { appId: "7", privateKeyPem: pem })).resolves.toBe("ghs_test");
    expect(hits).toBe(1);
    clearGithubTokenCache();
    await expect(githubInstallationToken(input, http, { appId: undefined, privateKeyPem: undefined })).rejects.toThrow(/not configured/);
  });
});

describe("GitLab host policy", () => {
  it("parses the operator allowlist and matches exact hosts only", () => {
    expect(parseGitlabPrivateHosts(" GitLab.Internal:8443, example.com. ,gitlab.internal")).toEqual(["gitlab.internal", "example.com"]);
    expect(isAllowlistedPrivateHost("gitlab.internal", ["gitlab.internal"])).toBe(true);
    expect(isAllowlistedPrivateHost("evil-gitlab.internal", ["gitlab.internal"])).toBe(false);
    expect(isAllowlistedPrivateHost("sub.gitlab.internal", ["gitlab.internal"])).toBe(false);
    expect(pemFromEnv("line1\\nline2")).toBe("line1\nline2");
  });

  it("only allowlisted GitLab hosts validate with private access; GitHub never does", async () => {
    const calls = () => (globalThis as { __gitGuardCalls?: boolean[] }).__gitGuardCalls ?? [];
    (globalThis as { __gitGuardCalls?: boolean[] }).__gitGuardCalls = [];
    await validateGitBaseUrl("https://gitlab.internal", { provider: "gitlab", gitlabPrivateHosts: ["gitlab.internal"] });
    await validateGitBaseUrl("https://other.internal", { provider: "gitlab", gitlabPrivateHosts: ["gitlab.internal"] });
    await validateGitBaseUrl("https://api.github.com", { provider: "github", gitlabPrivateHosts: ["api.github.com"] });
    expect(calls()).toEqual([true, false, false]);
  });
});
