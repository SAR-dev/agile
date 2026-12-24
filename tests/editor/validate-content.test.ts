import { describe, expect, it } from "vitest";
import { checkContentJson } from "@/lib/editor/validate-content";
import { ticketRefsFromJson } from "@/lib/wiki/content";

function docWithTicket(attrs: Record<string, unknown>) {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "ticket", attrs }] }],
  };
}

describe("ticket chip node validation", () => {
  it("accepts a well-formed chip", () => {
    expect(
      checkContentJson(docWithTicket({ projectKey: "DEMO", number: 42, title: "Big fix", status: "done" }), { label: "Page" }),
    ).toBeNull();
  });

  it("accepts a legacy chip without title/status snapshots", () => {
    expect(checkContentJson(docWithTicket({ projectKey: "DEMO", number: 42 }), { label: "Page" })).toBeNull();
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
      expect(checkContentJson(docWithTicket(attrs), { label: "Page" })).not.toBeNull();
    }
  });

  it("extracts chip references for backlinks, uppercasing the key", () => {
    expect(ticketRefsFromJson(docWithTicket({ projectKey: "demo", number: 42 }))).toEqual([{ projectKey: "DEMO", number: 42 }]);
  });
});
