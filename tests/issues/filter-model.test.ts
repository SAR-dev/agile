import { describe, expect, it } from "vitest";
import { applyIssueSheetParams, clearIssueSheetParams } from "@/lib/issues/filter-model";

describe("applyIssueSheetParams", () => {
  it("turns on and off only the chips the sheet owns", () => {
    const params = { q: "login", sort: "created", group: "Status", cf_x: "y", open: "1", assignee: "me" };
    expect(applyIssueSheetParams(params, { blocked: "1" })).toEqual({
      q: "login",
      sort: "created",
      group: "Status",
      cf_x: "y",
      blocked: "1",
    });
  });

  it("keeps an assignee that is not the sheet's own", () => {
    expect(applyIssueSheetParams({ assignee: "user-1" }, {})).toEqual({ assignee: "user-1" });
  });

  it("drops the me assignee when mine is turned off", () => {
    expect(applyIssueSheetParams({ assignee: "me" }, {})).toEqual({});
  });

  it("swaps the single release and component", () => {
    expect(applyIssueSheetParams({ release: "r1", component: "c1" }, { release: "r2", component: "c2" })).toEqual({
      release: "r2",
      component: "c2",
    });
  });
});

describe("clearIssueSheetParams", () => {
  it("clears the sheet's chips but keeps search, sort, group and other filters", () => {
    const params = {
      q: "login",
      sort: "created",
      group: "Status",
      cf_x: "y",
      open: "1",
      assignee: "me",
      priorities: "high,highest",
      release: "r1",
    };
    expect(clearIssueSheetParams(params)).toEqual({ q: "login", sort: "created", group: "Status", cf_x: "y" });
  });
});
