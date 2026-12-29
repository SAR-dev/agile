import { describe, expect, it } from "vitest";
import { renderDocMarkdown } from "@/lib/docs/render";

describe("docs image rendering", () => {
  it("rewrites relative tutorial screenshots to the public /docs/screenshots path", () => {
    const html = renderDocMarkdown("![Sign in](screenshots/02-sign-in.png)");
    expect(html).toContain('src="/docs/screenshots/02-sign-in.png"');
    expect(html).not.toContain('src="screenshots/');
  });

  it("keeps external image URLs untouched", () => {
    const html = renderDocMarkdown("![Logo](https://example.test/logo.png)");
    expect(html).toContain('src="https://example.test/logo.png"');
  });

  it("rewrites the parent-relative paths used by docs/ja", () => {
    const html = renderDocMarkdown("![Sign in](../screenshots/02-sign-in.png)");
    expect(html).toContain('src="/docs/screenshots/02-sign-in.png"');
  });
});
