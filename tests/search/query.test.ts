import { describe, expect, it } from "vitest";
import { coerceFieldValue, isStructuredQuery, parseSearchQuery, waitsForEnter } from "@/lib/search/query";
import { activeChipsFromParams, chipParams, matchesClientFilters } from "@/lib/tickets/filter-model";

describe("parseSearchQuery", () => {
  it("parses the documented JQL-lite example", () => {
    const parsed = parseSearchQuery(
      "key:DEMO-42 assignee:me status:done category:doing label:urgent sprint:active type:bug field_severity:high login broken",
    );
    expect(parsed.ticketKey).toEqual({ projectKey: "DEMO", number: 42 });
    expect(parsed.assignee).toBe("me");
    expect(parsed.status).toBe("done");
    expect(parsed.category).toBe("doing");
    expect(parsed.labels).toEqual(["urgent"]);
    expect(parsed.sprint).toBe("active");
    expect(parsed.type).toBe("bug");
    expect(parsed.fields).toEqual([{ key: "severity", value: "high" }]);
    expect(parsed.text).toBe("login broken");
  });

  it("falls back to full text for unknown keys and invalid values", () => {
    const parsed = parseSearchQuery("foo:bar category:sideways due:soon key:notakey");
    expect(parsed.text).toBe("foo:bar category:sideways due:soon key:notakey");
    expect(parsed.category).toBeUndefined();
    expect(parsed.due).toBeUndefined();
    expect(parsed.ticketKey).toBeUndefined();
  });

  it("keeps quoted phrases together and accepts quoted values", () => {
    const parsed = parseSearchQuery('"six box" label:"needs review" assignee:"Demo Member"');
    expect(parsed.text).toBe("six box");
    expect(parsed.labels).toEqual(["needs review"]);
    expect(parsed.assignee).toBe("Demo Member");
  });

  it("accepts valid due specs and repeatable labels", () => {
    expect(parseSearchQuery("due:overdue").due).toBe("overdue");
    expect(parseSearchQuery("due:2027-01-15").due).toBe("2027-01-15");
    expect(parseSearchQuery("label:a label:b").labels).toEqual(["a", "b"]);
  });

  it("returns empty text when only filters are present", () => {
    expect(parseSearchQuery("type:bug").text).toBe("");
    expect(parseSearchQuery("").text).toBe("");
  });
});

describe("coerceFieldValue", () => {
  it("coerces numbers, checkboxes and dates; rejects invalid shapes", () => {
    expect(coerceFieldValue("number", "8")).toEqual({ ok: true, value: 8 });
    expect(coerceFieldValue("number", "abc")).toEqual({ ok: false });
    expect(coerceFieldValue("checkbox", "true")).toEqual({ ok: true, value: true });
    expect(coerceFieldValue("checkbox", "yes")).toEqual({ ok: false });
    expect(coerceFieldValue("date", "2027-01-15")).toEqual({ ok: true, value: "2027-01-15" });
    expect(coerceFieldValue("date", "15/01/2027")).toEqual({ ok: false });
    expect(coerceFieldValue("text", " hello ")).toEqual({ ok: true, value: "hello" });
    expect(coerceFieldValue("select", "High")).toEqual({ ok: true, value: "High" });
  });
});

describe("priority and structured queries", () => {
  it("parses priority and leaves unknown values as text", () => {
    expect(parseSearchQuery("priority:HIGH").priority).toBe("high");
    expect(parseSearchQuery("priority:urgent").text).toBe("priority:urgent");
  });

  it("tells filters from plain text", () => {
    expect(isStructuredQuery(parseSearchQuery('"two words" foo:bar'))).toBe(false);
    expect(isStructuredQuery(parseSearchQuery("label:api"))).toBe(true);
    expect(waitsForEnter("status:")).toBe(true);
    expect(waitsForEnter("foo:bar")).toBe(false);
  });
});

describe("watching chip params (F4)", () => {
  it("round-trips through chipParams and activeChipsFromParams", () => {
    const on = chipParams({}, "watching", true);
    expect(on).toEqual({ watching: "1" });
    expect(activeChipsFromParams(on)).toContain("watching");
    expect(chipParams(on, "watching", false)).toEqual({});
  });
});

describe("matchesClientFilters", () => {
  const ticket = {
    key: "ENG-1",
    title: "Login broken",
    labels: ["urgent", "auth"],
    assigneeId: "u1",
    type: "bug",
    epicTitle: "Auth epic",
    blocked: true,
  };

  it("matches text against key, title and labels", () => {
    expect(matchesClientFilters(ticket, { text: "eng-1" })).toBe(true);
    expect(matchesClientFilters(ticket, { text: "URGENT" })).toBe(true);
    expect(matchesClientFilters(ticket, { text: "missing" })).toBe(false);
  });

  it("checks assignee, label, type, epic, mine and blocked", () => {
    expect(matchesClientFilters(ticket, { assigneeIds: ["u1"] })).toBe(true);
    expect(matchesClientFilters(ticket, { assigneeIds: ["u2"] })).toBe(false);
    expect(matchesClientFilters(ticket, { labels: ["auth"] })).toBe(true);
    expect(matchesClientFilters(ticket, { typeKeys: ["bug"] })).toBe(true);
    expect(matchesClientFilters(ticket, { typeKeys: ["task"] })).toBe(false);
    expect(matchesClientFilters(ticket, { epicTitles: ["Auth epic"] })).toBe(true);
    expect(matchesClientFilters(ticket, { mineForUserId: "u1" })).toBe(true);
    expect(matchesClientFilters(ticket, { mineForUserId: "u9" })).toBe(false);
    expect(matchesClientFilters(ticket, { blockedOnly: true })).toBe(true);
    expect(matchesClientFilters({ ...ticket, blocked: false }, { blockedOnly: true })).toBe(false);
  });
});
