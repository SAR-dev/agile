import { describe, expect, it } from "vitest";
import { headingSlug, renderDocMarkdown } from "@/lib/docs/render";
import { docFile, docSlugs, listDocs, readDoc } from "@/lib/docs/site";

describe("docs site", () => {
  it("lists only the user-facing docs with a title", () => {
    const docs = listDocs();
    const slugs = docSlugs();
    expect(slugs.filter((slug) => !slug.includes("/"))).toEqual([
      "architecture",
      "cloudflare",
      "docker",
      "features",
      "glossary",
      "notifications",
      "runbook",
      "user-guide",
    ]);
    expect(docs.every((doc) => doc.title.length > 0)).toBe(true);
  });

  it("lists index cards in the viewer's language", () => {
    const en = listDocs("en").find((doc) => doc.slug === "docker");
    const ja = listDocs("ja").find((doc) => doc.slug === "docker");
    expect(en?.title).toBe("Run Agile with Docker");
    expect(ja?.title).toBe("Docker で Agile を動かす");
    expect(ja?.summary).not.toBe(en?.summary);
    expect(listDocs("ja").every((doc) => doc.title.length > 0)).toBe(true);
  });

  it("serves English, the Japanese translation when present, and refuses unknown or non-public slugs", () => {
    expect(readDoc("features", "en")?.translated).toBe(false);
    const ja = readDoc("features", "ja");
    expect(ja?.translated).toBe(true);
    // JA translations remain for the user-facing set but may lag after EN rewrites.
    expect(typeof ja?.stale).toBe("boolean");
    // Internal/operator docs exist in the repo but are not hosted under /docs.
    expect(readDoc("env", "en")).toBeNull();
    expect(readDoc("decisions", "en")).toBeNull();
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

  it("publishes the nested architecture guide, with working links and screenshots", () => {
    expect(docSlugs()).toContain("architecture/guide");
    expect(docSlugs()).toContain("architecture/01-overview");
    expect(readDoc("architecture/01-overview", "ja")?.translated).toBe(true);
    expect(readDoc("architecture/README", "en")).toBeNull();
    expect(readDoc("architecture/../env", "en")).toBeNull();

    const html = renderDocMarkdown(
      "[a](02-identity.md) [b](README.md) [c](../runbook.md#top) [d](../env.md) ![s](../../screenshots/a.png)",
      "architecture/01-overview.md",
    );
    expect(html).toContain('href="/docs/architecture/02-identity"');
    expect(html).toContain('href="/docs/architecture/guide"');
    expect(html).toContain('href="/docs/runbook#top"');
    expect(html).not.toContain("/docs/env");
    expect(html).toContain('src="/docs/screenshots/a.png"');
  });

  it("has no dead /docs links anywhere in the architecture guide", () => {
    const slugs = docSlugs();
    for (const locale of ["en", "ja"]) {
      for (const slug of slugs.filter((entry) => entry.startsWith("architecture/"))) {
        const html = renderDocMarkdown(readDoc(slug, locale)?.markdown ?? "", docFile(slug));
        for (const [, target] of html.matchAll(/href="\/docs\/([^"#]+)/g)) expect(slugs).toContain(target);
      }
    }
  });
});
