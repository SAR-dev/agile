import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * /api/jobs/* authorization accepts the dedicated JOB_SECRET (CRON_SECRET
 * fallback) — never AUTH_SECRET, which HMACs login codes. Re-imported per
 * case because lib/env parses process.env at module load.
 */
async function loadAuthorize(vars: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(vars)) {
    vi.stubEnv(name, value);
  }
  return import("@/lib/jobs/authorize");
}

function request(token: string | null): Request {
  return new Request("http://localhost:4000/api/jobs/cleanup", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("authorizedJob", () => {
  it("accepts JOB_SECRET and rejects everything else, including AUTH_SECRET", async () => {
    const { authorizedJob } = await loadAuthorize({ NODE_ENV: "test", JOB_SECRET: "job-secret-0123456789", CRON_SECRET: undefined });
    expect(authorizedJob(request("job-secret-0123456789"))).toBe(true);
    expect(authorizedJob(request("dev-only-auth-secret-change-me"))).toBe(false);
    expect(authorizedJob(request("wrong-secret"))).toBe(false);
    expect(authorizedJob(request(null))).toBe(false);
  });

  it("falls back to CRON_SECRET when JOB_SECRET is unset", async () => {
    const { authorizedJob } = await loadAuthorize({ NODE_ENV: "test", JOB_SECRET: undefined, CRON_SECRET: "cron-secret-0123456789" });
    expect(authorizedJob(request("cron-secret-0123456789"))).toBe(true);
    expect(authorizedJob(request("dev-only-auth-secret-change-me"))).toBe(false);
  });

  it("fails closed when no job secret is configured", async () => {
    const { authorizedJob } = await loadAuthorize({ NODE_ENV: "test", JOB_SECRET: undefined, CRON_SECRET: undefined });
    expect(authorizedJob(request("dev-only-auth-secret-change-me"))).toBe(false);
    expect(authorizedJob(request("anything-at-all-012345"))).toBe(false);
  });
});
