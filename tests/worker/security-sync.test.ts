import { afterEach, describe, expect, it, vi } from "vitest";
import { classifyAddress } from "@/lib/ai/url-policy";
import { decryptWithKey, encryptWithKey } from "@/lib/crypto/secret-box";

/**
 * worker.js is a plain-CommonJS copy of security-sensitive rules (the
 * standalone image ships no TypeScript). These tests pin the copy against
 * the canonical implementations in lib/ so the two cannot drift apart:
 * address classification, webhook-secret decryption key derivation, and
 * the job-secret rules (JOB_SECRET / CRON_SECRET fallback, production
 * refusal of development defaults).
 */
const worker = require("../../worker.js") as {
  classifyIp: (address: string) => string;
  decryptWebhookSecret: (stored: string) => string;
  jobSecret: () => string;
  totpEncKey: () => string;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("worker classifyIp matches lib/ai/url-policy classifyAddress", () => {
  const cases = [
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "172.32.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "169.254.169.254",
    "100.100.100.200",
    "0.0.0.0",
    "224.0.0.1",
    "8.8.8.8",
    "1.1.1.1",
    "::1",
    "::",
    "fe80::1",
    "febf::1",
    "fd00:ec2::254",
    "fd12:3456::1",
    "fc00::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "2606:4700:4700::1111",
    "not-an-ip",
    "999.1.1.1",
    "",
  ];
  it.each(cases)("classifyIp(%s) === classifyAddress(%s)", (address) => {
    expect(worker.classifyIp(address)).toBe(classifyAddress(address));
  });
});

describe("worker decryptWebhookSecret matches lib/crypto/secret-box", () => {
  it("decrypts what encryptWithKey produced under the same TOTP_ENC_KEY", () => {
    vi.stubEnv("TOTP_ENC_KEY", "sync-test-totp-key-material");
    const stored = encryptWithKey("webhook-signing-secret", "sync-test-totp-key-material");
    expect(decryptWithKey(stored, "sync-test-totp-key-material")).toBe("webhook-signing-secret");
    expect(worker.decryptWebhookSecret(stored)).toBe("webhook-signing-secret");
  });
});

describe("worker secret derivation guards", () => {
  it("jobSecret prefers JOB_SECRET, falls back to CRON_SECRET, then the dev default", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("JOB_SECRET", "job-secret-0123456789");
    vi.stubEnv("CRON_SECRET", "cron-secret-0123456789");
    expect(worker.jobSecret()).toBe("job-secret-0123456789");
    vi.stubEnv("JOB_SECRET", "");
    expect(worker.jobSecret()).toBe("cron-secret-0123456789");
    vi.stubEnv("CRON_SECRET", "");
    expect(worker.jobSecret()).toBe("dev-only-job-secret-change-me");
  });

  it("jobSecret and totpEncKey refuse missing/default secrets in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JOB_SECRET", "");
    vi.stubEnv("CRON_SECRET", "");
    expect(() => worker.jobSecret()).toThrow(/JOB_SECRET/);
    vi.stubEnv("TOTP_ENC_KEY", "");
    expect(() => worker.totpEncKey()).toThrow(/TOTP_ENC_KEY/);
    vi.stubEnv("TOTP_ENC_KEY", "dev-only-totp-encryption-key-change-me-000000");
    expect(() => worker.totpEncKey()).toThrow(/TOTP_ENC_KEY/);
  });

  it("totpEncKey returns the development default outside production", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("TOTP_ENC_KEY", "");
    expect(worker.totpEncKey()).toBe("dev-only-totp-encryption-key-change-me-000000");
  });
});
