import { describe, expect, it } from "vitest";
import { listHref, parseListQuery } from "@/lib/feedback/query";

describe("feedback list query", () => {
  it("reads filters from the URL", () => {
    expect(parseListQuery({ kind: "bug", status: "done", sort: "newest", page: "3" })).toEqual({
      kind: "bug",
      status: "done",
      sort: "newest",
      page: 3,
    });
  });

  it("falls back on bad or repeated values instead of failing", () => {
    expect(parseListQuery({ kind: "all", status: ["done", "open"], sort: "x", page: "-1" })).toEqual({
      kind: undefined,
      status: undefined,
      sort: "votes",
      page: 1,
    });
  });

  it("builds links that leave defaults out", () => {
    expect(listHref({ sort: "votes", page: 1 })).toBe("/feedback");
    expect(listHref({ kind: "feature", sort: "newest", page: 2 })).toBe("/feedback?kind=feature&sort=newest&page=2");
  });
});
