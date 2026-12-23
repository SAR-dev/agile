import { describe, expect, it } from "vitest";
import { headingSlug, renderDocMarkdown } from "@/lib/docs/render";
import { docSlugs, listDocs, readDoc } from "@/lib/docs/site";

describe("docs site", () => {
  it("lists every markdown doc with a title", () => {
    const docs = listDocs();
    expect(docs.length).toBeGreaterThan(5);
    expect(docs.every((doc) => doc.title.length > 0)).toBe(true);
    expect(docSlugs()).toContain("features");
  });

  it("serves English, the Japanese translation when present, and refuses unknown slugs", () => {
    expect(readDoc("features", "en")?.translated).toBe(false);
    const ja = readDoc("features", "ja");
    expect(ja?.translated).toBe(true);
    expect(ja?.stale).toBe(false);
    expect(readDoc("no-such-doc", "en")).toBeNull();
    expect(readDoc("..", "en")).toBeNull();
    expect(readDoc("ja", "en")).toBeNull();
  });

  it("renders markdown to sanitized html with heading ids and rewritten doc links", () => {
    const html = renderDocMarkdown("# Hello world\n\nSee [env](env.md#top) and <script>alert(1)</script>.");
    expect(html).toContain('<h1 id="hello-world">');
    expect(html).toContain('href="/docs/env#top"');
    expect(html).not.toContain("<script");
    expect(headingSlug("Running with Docker")).toBe("running-with-docker");
    expect(headingSlug("API、Webhook、自動化")).toBe("apiwebhook自動化");
  });
});
