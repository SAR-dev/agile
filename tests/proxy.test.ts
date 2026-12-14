import type { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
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
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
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
    const response = proxy(fakeRequest("https://example.test/w/demo/issues?status=open"));
    expect(response.headers.get("location")).toBe("https://example.test/login?next=%2Fw%2Fdemo%2Fissues%3Fstatus%3Dopen");
  });

  it("sets the security headers on non-guarded responses", async () => {
    const response = proxy(fakeRequest("https://example.test/w/demo/issues?status=open", true));
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
