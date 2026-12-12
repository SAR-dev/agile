import { describe, expect, it } from "vitest";
import { isUnassignedQuery, matchAssigneeIds, matchStatuses } from "@/lib/search/resolve";

const STATUSES = [
  { id: "s1", key: "todo", name: "To do", category: "todo" },
  { id: "s2", key: "in_progress", name: "In Progress", category: "doing" },
  { id: "s3", key: "in_review", name: "In Review", category: "doing" },
  { id: "s4", key: "done", name: "Done", category: "done" },
];

describe("matchStatuses", () => {
  it("accepts keys, display names and loose punctuation/case", () => {
    expect(matchStatuses("in_progress", STATUSES).statusIds).toEqual(["s2"]);
    expect(matchStatuses("In Progress", STATUSES).statusIds).toEqual(["s2"]);
    expect(matchStatuses("in-progress", STATUSES).statusIds).toEqual(["s2"]);
    expect(matchStatuses("INPROGRESS", STATUSES).statusIds).toEqual(["s2"]);
    expect(matchStatuses("  in   review ", STATUSES).statusIds).toEqual(["s3"]);
    expect(matchStatuses("To do", STATUSES).statusIds).toEqual(["s1"]);
  });

  it("falls back to category only when no status matches", () => {
    expect(matchStatuses("doing", STATUSES)).toEqual({ statusIds: [], category: "doing" });
    expect(matchStatuses("done", STATUSES).statusIds).toEqual(["s4"]);
  });

  it("matches nothing for unknown values", () => {
    expect(matchStatuses("nope", STATUSES)).toEqual({ statusIds: [] });
  });
});

const PEOPLE = [
  { id: "u1", name: "Ada Owner", email: "ada@example.test" },
  { id: "u2", name: "Mo Member", email: "mo.member@example.test" },
  { id: "u3", name: "Ada Other", email: "ada.other@example.test" },
];

describe("matchAssigneeIds", () => {
  it("accepts full names case-insensitively", () => {
    expect(matchAssigneeIds("ada owner", PEOPLE)).toEqual(["u1"]);
    expect(matchAssigneeIds("  Mo   Member ", PEOPLE)).toEqual(["u2"]);
  });

  it("accepts first and last name tokens, ambiguously", () => {
    expect(matchAssigneeIds("Ada", PEOPLE)).toEqual(["u1", "u3"]);
    expect(matchAssigneeIds("Owner", PEOPLE)).toEqual(["u1"]);
    expect(matchAssigneeIds("Member", PEOPLE)).toEqual(["u2"]);
  });

  it("accepts exact emails and email local parts", () => {
    expect(matchAssigneeIds("ADA@EXAMPLE.TEST", PEOPLE)).toEqual(["u1"]);
    expect(matchAssigneeIds("mo.member", PEOPLE)).toEqual(["u2"]);
    expect(matchAssigneeIds("ada", PEOPLE)).toContain("u1");
  });

  it("matches nobody for unknown values", () => {
    expect(matchAssigneeIds("Nobody Here", PEOPLE)).toEqual([]);
    expect(matchAssigneeIds("nobody@example.test", PEOPLE)).toEqual([]);
  });
});

describe("isUnassignedQuery", () => {
  it("recognises unassigned spellings", () => {
    expect(isUnassignedQuery("unassigned")).toBe(true);
    expect(isUnassignedQuery("None")).toBe(true);
    expect(isUnassignedQuery("no-one")).toBe(true);
    expect(isUnassignedQuery("Ada")).toBe(false);
  });
});
