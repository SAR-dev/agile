import { afterEach, describe, expect, it, vi } from "vitest";

async function clientIpWith(trust: string, forwarded?: string): Promise<string> {
  vi.stubEnv("TRUST_PROXY", trust);
  vi.resetModules();
  const { clientIp } = await import("@/lib/auth/http");
  const request = new Request("http://localhost/api/auth/verify-code", {
    headers: forwarded ? { "x-forwarded-for": forwarded } : {},
  });
  return clientIp(request);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("clientIp rate-limit identity", () => {
  it("ignores a forged X-Forwarded-For when the app is not behind a trusted proxy", async () => {
    expect(await clientIpWith("0", "203.0.113.9")).toBe("0.0.0.0");
    expect(await clientIpWith("false", "203.0.113.9")).toBe("0.0.0.0");
  });

  it("uses the proxy's forwarded IP when TRUST_PROXY is enabled", async () => {
    expect(await clientIpWith("1", "203.0.113.9")).toBe("203.0.113.9");
  });

  it("uses the rightmost valid hop, never a client-supplied first value", async () => {
    expect(await clientIpWith("1", "203.0.113.9, 10.0.0.5")).toBe("10.0.0.5");
  });

  it("falls back to a shared bucket for invalid or missing values", async () => {
    expect(await clientIpWith("1", "not-an-ip")).toBe("0.0.0.0");
    expect(await clientIpWith("1")).toBe("0.0.0.0");
  });
});
