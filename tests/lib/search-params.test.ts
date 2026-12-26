import { describe, expect, it } from "vitest";
import {
  firstParam,
  firstValues,
  paramValues,
  searchParamsKeepRepeated,
  searchParamsToRecord,
  toSearchParams,
} from "@/lib/search-params";

describe("firstParam", () => {
  it("returns the first value or null", () => {
    expect(firstParam("a")).toBe("a");
    expect(firstParam(["a", "b"])).toBe("a");
    expect(firstParam(undefined)).toBeNull();
    expect(firstParam("")).toBeNull();
    expect(firstParam([])).toBeNull();
  });
});

describe("searchParamsToRecord", () => {
  it("keeps first values and excludes keys", () => {
    expect(searchParamsToRecord({ a: "1", b: ["2", "3"], selected: "x", empty: "" })).toEqual({ a: "1", b: "2" });
  });
  it("defaults to excluding selected", () => {
    expect(searchParamsToRecord({ selected: "y" })).toEqual({});
  });
});

describe("paramValues", () => {
  it("returns all non-empty values", () => {
    expect(paramValues("a")).toEqual(["a"]);
    expect(paramValues(["a", "", "b"])).toEqual(["a", "b"]);
    expect(paramValues(null)).toEqual([]);
    expect(paramValues(undefined)).toEqual([]);
  });
});

describe("searchParamsKeepRepeated", () => {
  it("keeps repeated params as arrays", () => {
    expect(searchParamsKeepRepeated({ a: ["1", "2"], b: "3", selected: "x" })).toEqual({ a: ["1", "2"], b: "3" });
  });
});

describe("firstValues", () => {
  it("collapses to first values", () => {
    expect(firstValues({ a: ["1", "2"], b: "3" })).toEqual({ a: "1", b: "3" });
  });
});

describe("toSearchParams", () => {
  it("repeats repeated params", () => {
    const params = toSearchParams({ a: ["1", "2"], b: "3" });
    expect(params.getAll("a")).toEqual(["1", "2"]);
    expect(params.get("b")).toBe("3");
  });
});
