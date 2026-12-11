import { describe, expect, it } from "vitest";
import { checkContentJson } from "@/lib/editor/validate-content";
import { issueRefsFromJson } from "@/lib/wiki/content";

function docWithIssue(attrs: Record<string, unknown>) {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "issue", attrs }] }],
  };
}

describe("issue chip node validation", () => {
  it("accepts a well-formed chip", () => {
    expect(
      checkContentJson(docWithIssue({ projectKey: "DEMO", number: 42, title: "Big fix", status: "done" }), { label: "Page" }),
    ).toBeNull();
  });

  it("accepts a legacy chip without title/status snapshots", () => {
    expect(checkContentJson(docWithIssue({ projectKey: "DEMO", number: 42 }), { label: "Page" })).toBeNull();
  });

  it("rejects malformed references", () => {
    for (const attrs of [
      { projectKey: "", number: 42 },
      { projectKey: "DE-MO", number: 42 },
      { projectKey: "DEMO", number: 0 },
      { projectKey: "DEMO", number: 1.5 },
      { projectKey: "DEMO", number: "42" },
      { projectKey: "DEMO", number: 42, status: "blocked" },
      { projectKey: "DEMO", number: 42, title: 7 },
    ]) {
      expect(checkContentJson(docWithIssue(attrs), { label: "Page" })).not.toBeNull();
    }
  });

  it("extracts chip references for backlinks, uppercasing the key", () => {
    expect(issueRefsFromJson(docWithIssue({ projectKey: "demo", number: 42 }))).toEqual([{ projectKey: "DEMO", number: 42 }]);
  });
});
