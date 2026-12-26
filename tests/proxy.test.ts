import type { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

class FakeNextUrl extends URL {
  clone(): URL {
    return new URL(this.href);
  }
}

/** Minimal request stand-in: proxy() only reads nextUrl and cookies. */
function fakeRequest(url: string, signedIn = false): NextRequest {
  return {
    nextUrl: new FakeNextUrl(url),
    cookies: { has: () => signedIn },
  } as unknown as NextRequest;
}

describe("proxy CSP", () => {
  it("allows self-hosted and inline scripts so pages hydrate", async () => {
    const response = proxy(fakeRequest("https://example.test/"));
    const csp = response.headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'");
    // WebAssembly may compile, but arbitrary JS eval stays off outside development.
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("script-src-attr 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("does not use strict-dynamic without nonces (it blocks every script)", async () => {
    const response = proxy(fakeRequest("https://example.test/"));
    const csp = response.headers.get("Content-Security-Policy") ?? "";
    expect(csp).not.toContain("strict-dynamic");
  });

  it("redirects signed-out visitors from guarded areas to sign-in with a return path", async () => {
    const response = proxy(fakeRequest("https://example.test/w/demo/tickets?status=open"));
    expect(response.headers.get("location")).toBe("https://example.test/login?next=%2Fw%2Fdemo%2Ftickets%3Fstatus%3Dopen");
  });

  it("adds no frame-src while DIAGRAMS_URL is unset (default unchanged)", async () => {
    const response = proxy(fakeRequest("https://example.test/"));
    const csp = response.headers.get("Content-Security-Policy") ?? "";
    expect(csp).not.toContain("frame-src");
  });

  it("allows framing only the configured diagrams origin when DIAGRAMS_URL is set", async () => {
    process.env.DIAGRAMS_URL = "https://diagrams.example.test/some/path?embed=1";
    vi.resetModules();
    try {
      const fresh = await import("@/proxy");
      const response = fresh.proxy(fakeRequest("https://example.test/"));
      const csp = response.headers.get("Content-Security-Policy") ?? "";
      expect(csp).toContain("frame-src 'self' https://diagrams.example.test");
      expect(csp).not.toContain("diagrams.example.test/some/path");
      expect(csp).toContain("frame-ancestors 'none'");
    } finally {
      delete process.env.DIAGRAMS_URL;
    }
  });

  it("sets the security headers on non-guarded responses", async () => {
    const response = proxy(fakeRequest("https://example.test/w/demo/tickets?status=open", true));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });
});

describe("proxy sign-in guard", () => {
  it("sends a signed-out visitor to sign in and back to the feedback board", () => {
    const response = proxy(fakeRequest("https://example.test/feedback?kind=bug"));
    expect(response.headers.get("location")).toContain("/login?next=%2Ffeedback%3Fkind%3Dbug");
  });
});
