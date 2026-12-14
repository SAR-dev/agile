import { describe, expect, it } from "vitest";
import { defaultHomePath, loginHref, safeNext } from "@/lib/auth/redirect";

describe("sign-in return path", () => {
  it("accepts same-origin absolute paths", () => {
    expect(safeNext("/w/demo")).toBe("/w/demo");
    expect(safeNext("/admin/users?q=x")).toBe("/admin/users?q=x");
    expect(loginHref("/w/demo")).toBe("/login?next=%2Fw%2Fdemo");
  });

  it("rejects open-redirect and protocol-relative values", () => {
    for (const value of ["https://evil.test", "//evil.test", "/\\evil.test", "w/demo", "", undefined, ["/w"]]) {
      expect(safeNext(value), String(value)).toBeNull();
    }
  });

  it("lands system admins on /admin and everyone else on the workspace picker", () => {
    expect(defaultHomePath(true)).toBe("/admin");
    expect(defaultHomePath(false)).toBe("/w");
  });

  it("rejects control-character and backslash forms browsers normalize off-site", () => {
    for (const value of ["/\t/evil.test", "/\n/evil.test", "/\r/evil.test", "/\\evil.test", "/ /evil.test", "/\u007f/evil.test"]) {
      expect(safeNext(value), JSON.stringify(value)).toBeNull();
    }
    // Percent-encoded forms stay same-origin paths and remain acceptable.
    expect(safeNext("/%09/evil.test")).toBe("/%09/evil.test");
  });
});
