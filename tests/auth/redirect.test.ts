import { describe, expect, it } from "vitest";
import { loginHref, safeNext } from "@/lib/auth/redirect";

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
});
