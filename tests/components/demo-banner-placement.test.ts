import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The "Demo mode" strip belongs to the sign-in and code pages only; the showcase previews the component.
 */
const ROOT = path.resolve(__dirname, "../..");
const ALLOWED = new Set(["app/login/code/page.tsx", "app/login/page.tsx", "app/showcase/auth-demos.tsx"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("DemoBanner placement", () => {
  it("is imported only by the sign-in page, the code page and the showcase", () => {
    const users = [...sourceFiles(path.join(ROOT, "app")), ...sourceFiles(path.join(ROOT, "components"))]
      .filter((file) => readFileSync(file, "utf8").includes("auth/demo-banner"))
      .map((file) => path.relative(ROOT, file).split(path.sep).join("/"));
    expect(users.sort()).toEqual([...ALLOWED].sort());
  });
});
