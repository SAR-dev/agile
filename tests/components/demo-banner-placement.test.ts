import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The "Demo mode" strip is rendered once, by the root layout, so it looks the same on every page.
 * Any other page or component rendering it again would show it twice, so only the layout and the
 * showcase (which previews the component) may import it.
 */
const ROOT = path.resolve(__dirname, "../..");
const ALLOWED = new Set(["app/layout.tsx", "app/showcase/auth-demos.tsx", "components/auth/demo-banner.tsx"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("DemoBanner placement", () => {
  it("is imported only by the root layout and the showcase", () => {
    const users = [...sourceFiles(path.join(ROOT, "app")), ...sourceFiles(path.join(ROOT, "components"))]
      .filter((file) => readFileSync(file, "utf8").includes("auth/demo-banner"))
      .map((file) => path.relative(ROOT, file).split(path.sep).join("/"));
    expect(users.filter((file) => !ALLOWED.has(file))).toEqual([]);
    expect(users).toContain("app/layout.tsx");
  });
});
