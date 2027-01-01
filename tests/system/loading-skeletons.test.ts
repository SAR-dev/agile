import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Segments drawn inside the shell. `app/w/loading.tsx` (the picker) is outside it. */
const SHELL_AREAS = ["app/account", "app/admin", "app/feedback", "app/notes", "app/w/[ws]"];
/** Column layouts, the only exceptions to `PageSkeleton`. */
const EXCEPTIONS: Record<string, string> = {
  "app/notes/loading.tsx": "NotesSkeleton",
  "app/w/[ws]/chat/loading.tsx": "ChatSkeleton",
};

const loadingFiles = SHELL_AREAS.flatMap((area) =>
  readdirSync(path.join(process.cwd(), area), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name === "loading.tsx")
    .map((entry) => path.relative(process.cwd(), path.join(entry.parentPath, entry.name))),
);

describe("shell loading skeletons", () => {
  it("renders PageSkeleton everywhere in the shell except Chat and Notes", () => {
    expect(loadingFiles.length).toBeGreaterThan(Object.keys(EXCEPTIONS).length);
    for (const file of loadingFiles) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      const component = EXCEPTIONS[file] ?? "PageSkeleton";
      expect(source, file).toMatch(new RegExp(`<${component}[\\s/]`));
      expect(source, file).not.toContain("<Skeleton");
    }
  });

  it("picks the page area by path in ShellSkeleton with an h-14 sidebar header", () => {
    const source = readFileSync(path.join(process.cwd(), "components/shell/shell-skeleton.tsx"), "utf8");
    expect(source).toContain("PageSkeletonBody");
    expect(source).toContain("ChatSkeleton");
    expect(source).toContain("NotesSkeleton");
    expect(source).toContain("h-14");
  });

  it("has deleted the per-page meeting form variant", () => {
    expect(existsSync(path.join(process.cwd(), "components/meetings/meeting-form-skeleton.tsx"))).toBe(false);
  });
});
