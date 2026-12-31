import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * lib/env.ts parses the environment at import time and (in production)
 * refuses the published development-default secrets. Each case re-imports
 * the module fresh with a stubbed environment.
 */
async function importEnv(vars: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(vars)) {
    vi.stubEnv(name, value);
  }
  return import("@/lib/env");
}

const REAL = {
  AUTH_SECRET: "real-auth-secret-0123456789",
  TOTP_ENC_KEY: "real-totp-encryption-key-0123456789",
  AI_ENC_KEY: "real-ai-encryption-key-0123456789ab",
  RUSTFS_ACCESS_KEY: "ci-rustfs-access-key",
  RUSTFS_SECRET_KEY: "ci-rustfs-secret-key-0123456789",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("production secret guard", () => {
  it("refuses to start in production with development-default secrets", async () => {
    await expect(
      importEnv({
        NODE_ENV: "production",
        AUTH_SECRET: undefined,
        TOTP_ENC_KEY: undefined,
        AI_ENC_KEY: undefined,
        RUSTFS_ACCESS_KEY: undefined,
        RUSTFS_SECRET_KEY: undefined,
      }),
    ).rejects.toThrow(/development-default secrets: AUTH_SECRET, TOTP_ENC_KEY, AI_ENC_KEY, RUSTFS_ACCESS_KEY, RUSTFS_SECRET_KEY/);
  });

  it("names only the secrets still on their defaults", async () => {
    await expect(importEnv({ NODE_ENV: "production", ...REAL, TOTP_ENC_KEY: undefined })).rejects.toThrow(
      /development-default secrets: TOTP_ENC_KEY\. /,
    );
  });

  it("starts in production when every secret is overridden", async () => {
    const mod = await importEnv({ NODE_ENV: "production", ...REAL });
    expect(mod.env.AUTH_SECRET).toBe(REAL.AUTH_SECRET);
  });

  it("also refuses the published storage credentials and a dev-valued JOB_SECRET", async () => {
    await expect(
      importEnv({ NODE_ENV: "production", ...REAL, RUSTFS_ACCESS_KEY: undefined, RUSTFS_SECRET_KEY: undefined }),
    ).rejects.toThrow(/development-default secrets: RUSTFS_ACCESS_KEY, RUSTFS_SECRET_KEY/);
    await expect(importEnv({ NODE_ENV: "production", ...REAL, JOB_SECRET: "dev-only-job-secret-change-me" })).rejects.toThrow(
      /development-default secrets: JOB_SECRET/,
    );
  });

  it("still allows the defaults during the production build (no runtime secrets)", async () => {
    const mod = await importEnv({
      NODE_ENV: "production",
      NEXT_PHASE: "phase-production-build",
      AUTH_SECRET: undefined,
      TOTP_ENC_KEY: undefined,
      AI_ENC_KEY: undefined,
    });
    expect(mod.env.NODE_ENV).toBe("production");
  });

  it("keeps the convenient defaults in development", async () => {
    const mod = await importEnv({ NODE_ENV: "development", AUTH_SECRET: undefined, TOTP_ENC_KEY: undefined, AI_ENC_KEY: undefined });
    expect(mod.env.AUTH_SECRET).toBe(mod.DEV_AUTH_SECRET);
  });
});
