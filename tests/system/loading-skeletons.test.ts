import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Shell-area loading files and the skeleton each must render (plan Phase 2). */
const SHELL_LOADING: Record<string, string> = {
  "app/account/loading.tsx": "PageSkeleton",
  "app/admin/loading.tsx": "PageSkeleton",
  "app/feedback/loading.tsx": "PageSkeleton",
  "app/notes/loading.tsx": "NotesSkeleton",
  "app/w/[ws]/chat/loading.tsx": "ChatSkeleton",
  "app/w/[ws]/loading.tsx": "PageSkeleton",
  "app/w/[ws]/meetings/[meetingId]/edit/loading.tsx": "PageSkeleton",
  "app/w/[ws]/meetings/calendar/loading.tsx": "PageSkeleton",
  "app/w/[ws]/meetings/new/loading.tsx": "PageSkeleton",
  "app/w/[ws]/people/[userId]/loading.tsx": "PageSkeleton",
  "app/w/[ws]/settings/ai/loading.tsx": "PageSkeleton",
};

describe("shell loading skeletons", () => {
  it("renders PageSkeleton everywhere in the shell except Chat and Notes", () => {
    for (const [file, component] of Object.entries(SHELL_LOADING)) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source, file).toContain(component);
      if (component === "PageSkeleton") expect(source, file).not.toContain("MeetingFormSkeleton");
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
