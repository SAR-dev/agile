import { describe, expect, it } from "vitest";
import { resolveVersion, sanitizeVersion, stampSw } from "../../scripts/stamp-sw.mjs";

const SOURCE = 'const VERSION = "__APP_VERSION__";\nconst OTHER = 1;\n';

describe("stampSw", () => {
  it("replaces the placeholder with the version", () => {
    expect(stampSw(SOURCE, "v1.2.3")).toEqual({
      source: 'const VERSION = "v1.2.3";\nconst OTHER = 1;\n',
      changed: true,
    });
  });

  it("keeps surrounding lines intact", () => {
    const { source } = stampSw(SOURCE, "v1.2.3");
    expect(source).toContain("const OTHER = 1;");
  });

  it("is idempotent for the same version", () => {
    const once = stampSw(SOURCE, "v1.2.3").source;
    expect(stampSw(once, "v1.2.3")).toEqual({ source: once, changed: false });
  });

  it("restamps an already stamped worker for a new deploy", () => {
    const once = stampSw(SOURCE, "v1.2.3").source;
    expect(stampSw(once, "v1.2.4").source).toContain('const VERSION = "v1.2.4";');
  });

  it("sanitizes characters that are unsafe in a cache name", () => {
    expect(stampSw(SOURCE, "feat/foo bar").source).toContain('const VERSION = "feat-foo-bar";');
  });

  it("throws when the worker has no VERSION line", () => {
    expect(() => stampSw("self.addEventListener('install', () => {});", "v1")).toThrow(/VERSION/);
  });

  it("throws on an empty version", () => {
    expect(() => stampSw(SOURCE, "  ")).toThrow(/empty version/);
  });
});

describe("resolveVersion", () => {
  it("prefers --version, then APP_VERSION, then VERCEL_GIT_COMMIT_SHA, then GITHUB_SHA", () => {
    const all = { APP_VERSION: "app", VERCEL_GIT_COMMIT_SHA: "vercel", GITHUB_SHA: "gh" };
    expect(resolveVersion(["--version", "arg"], all)).toBe("arg");
    expect(resolveVersion([], all)).toBe("app");
    expect(resolveVersion([], { VERCEL_GIT_COMMIT_SHA: "vercel", GITHUB_SHA: "gh" })).toBe("vercel");
    expect(resolveVersion([], { GITHUB_SHA: "gh" })).toBe("gh");
  });

  it("returns an empty string when nothing is set", () => {
    expect(resolveVersion([], {})).toBe("");
  });
});

describe("sanitizeVersion", () => {
  it("trims and replaces unsafe characters", () => {
    expect(sanitizeVersion("  refs/heads/main  ")).toBe("refs-heads-main");
  });
});
