import { describe, expect, it } from "vitest";
import {
  activeChipsFromParams,
  applyTicketSheetParams,
  chipParams,
  clearTicketFilterParams,
  isTicketToggleOn,
  matchesClientFilters,
  ticketSheetDraft,
} from "@/lib/tickets/filter-model";

describe("applyTicketSheetParams", () => {
  it("turns on and off only the chips the sheet owns", () => {
    const params = { q: "login", sort: "created", group: "Status", cf_x: "y", open: "1", assignee: "me" };
    expect(applyTicketSheetParams(params, { blocked: "1" })).toEqual({
      q: "login",
      sort: "created",
      group: "Status",
      cf_x: "y",
      blocked: "1",
    });
  });

  it("drops an assignee the draft unset", () => {
    expect(applyTicketSheetParams({ assignee: "user-1" }, {})).toEqual({});
  });

  it("drops the me assignee when mine is turned off", () => {
    expect(applyTicketSheetParams({ assignee: "me" }, {})).toEqual({});
  });

  it("swaps the single release and component", () => {
    expect(applyTicketSheetParams({ release: "r1", component: "c1" }, { release: "r2", component: "c2" })).toEqual({
      release: "r2",
      component: "c2",
    });
  });
});

describe("clearTicketFilterParams", () => {
  it("clears every chip, URL-only ones included, but keeps search, sort and group", () => {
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
    expect(clearTicketFilterParams(params)).toEqual({ q: "login", sort: "created", group: "Status" });
  });
});

describe("priorities the high toggle does not own", () => {
  it("is owned by the Priority field, and survives turning the high chip off", () => {
    const params = { priorities: "low" };
    expect(applyTicketSheetParams(params, ticketSheetDraft(params))).toEqual(params);
    expect(applyTicketSheetParams(params, {})).toEqual({});
    expect(clearTicketFilterParams(params)).toEqual({});
    expect(chipParams(params, "high", false)).toEqual(params);
  });

  it("keeps a wider list that includes high", () => {
    const params = { priorities: "high,low" };
    expect(applyTicketSheetParams(params, ticketSheetDraft(params))).toEqual(params);
    expect(chipParams(params, "high", true)).toEqual(params);
    expect(clearTicketFilterParams(params)).toEqual({});
  });

  it("does not read highest alone as the high toggle", () => {
    expect(activeChipsFromParams({ priorities: "highest" })).toEqual(["priorities:highest"]);
  });
});

describe("toggle and field pairs", () => {
  it("reads mine and bugs from the assignee and type draft values", () => {
    const draft = ticketSheetDraft({ assignee: "me", type: "bug", sort: "created" });
    expect(draft).toEqual({ assignee: "me", type: "bug" });
    expect(isTicketToggleOn(draft, "mine")).toBe(true);
    expect(isTicketToggleOn(draft, "bug")).toBe(true);
    expect(isTicketToggleOn({ assignee: "user-1", type: "task" }, "mine")).toBe(false);
  });
});

describe("one chip per filter", () => {
  it("gives each label and URL-only param its own removable chip", () => {
    const params = { assignee: "me", label: "a,b", category: "todo", cf_x: "y" };
    expect(activeChipsFromParams(params)).toEqual(["mine", "label:a", "label:b", "category:todo", "cf_x:y"]);
    expect(chipParams(params, "label:a", false)).toEqual({ ...params, label: "b" });
  });
});

describe("matchesClientFilters with several values", () => {
  const ticket = { key: "A-1", title: "Login", labels: ["ui"], assigneeId: "aki", type: "bug", epicTitle: "Launch", blocked: false };

  it("matches any value within a filter", () => {
    expect(matchesClientFilters(ticket, { typeKeys: ["task", "bug"], assigneeIds: ["rafi", "aki"] })).toBe(true);
    expect(matchesClientFilters(ticket, { labels: ["api", "ui"], epicTitles: ["Billing", "Launch"] })).toBe(true);
  });

  it("requires every filter to match", () => {
    expect(matchesClientFilters(ticket, { typeKeys: ["bug"], assigneeIds: ["rafi"] })).toBe(false);
  });

  it("treats My tickets as one more assignee", () => {
    expect(matchesClientFilters(ticket, { assigneeIds: ["rafi"], mineForUserId: "aki" })).toBe(true);
    expect(matchesClientFilters(ticket, { mineForUserId: "rafi" })).toBe(false);
  });
});
