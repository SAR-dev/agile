import { describe, expect, it } from "vitest";
import { parsePlaceSearch } from "@/lib/places/search-params";

describe("parsePlaceSearch", () => {
  it("keeps valid date, time and duration", () => {
    expect(parsePlaceSearch({ date: "2027-02-01", time: "09:30", duration: "45" }, "2027-01-02")).toEqual({
      date: "2027-02-01",
      time: "09:30",
      durationMinutes: 45,
    });
  });

  it("falls back to defaults for every invalid or missing value", () => {
    expect(parsePlaceSearch({}, "2027-01-02")).toEqual({ date: "2027-01-02", time: "", durationMinutes: 30 });
    expect(parsePlaceSearch({ date: ["2027-02-01", "2027-02-02"], time: "24:00", duration: "4" }, "2027-01-02")).toEqual({
      date: "2027-02-01",
      time: "",
      durationMinutes: 30,
    });
    expect(parsePlaceSearch({ date: "not-a-date", time: "9:30", duration: "999" }, "2027-01-02")).toEqual({
      date: "2027-01-02",
      time: "",
      durationMinutes: 30,
    });
  });
});
