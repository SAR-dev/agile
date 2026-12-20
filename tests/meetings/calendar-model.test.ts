import { describe, expect, it } from "vitest";
import {
  meetingCalendarDays,
  meetingsCalendarHref,
  meetingsCalendarWindow,
  meetingsListHref,
  parseMeetingsCalendarParams,
} from "@/lib/meetings/calendar-model";

const TODAY = "2026-12-20";

describe("parseMeetingsCalendarParams", () => {
  it("defaults to the viewer's current month, month view and no filter", () => {
    const state = parseMeetingsCalendarParams({}, TODAY);
    expect(state.month.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(state).toMatchObject({ view: "month", query: "", kind: undefined, project: undefined, includeArchived: false });
  });

  it("reads every parameter", () => {
    const state = parseMeetingsCalendarParams(
      { month: "2027-02", view: "agenda", q: "  sprint ", kind: "retro", project: "ENG", archived: "1" },
      TODAY,
    );
    expect(state.month.toISOString()).toBe("2027-02-01T00:00:00.000Z");
    expect(state).toMatchObject({ view: "agenda", query: "sprint", kind: "retro", project: "ENG", includeArchived: true });
  });

  it("falls back to the defaults for invalid values", () => {
    const state = parseMeetingsCalendarParams({ month: "2026-13", view: "week", kind: "party", archived: "yes", project: "" }, TODAY);
    expect(state.month.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(state).toMatchObject({ view: "month", kind: undefined, project: undefined, includeArchived: false });
  });

  it("takes the first value of a repeated parameter", () => {
    const state = parseMeetingsCalendarParams({ month: ["2027-03", "2027-04"], kind: ["review", "retro"] }, TODAY);
    expect(state.month.toISOString()).toBe("2027-03-01T00:00:00.000Z");
    expect(state.kind).toBe("review");
  });
});

describe("meetingsCalendarWindow", () => {
  const month = new Date(Date.UTC(2026, 11, 1));
  it("loads the whole month grid for the month view", () => {
    expect(meetingsCalendarWindow(month, "month")).toEqual({ from: "2026-11-30", to: "2027-01-10" });
  });
  it("loads just the month for the agenda", () => {
    expect(meetingsCalendarWindow(month, "agenda")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("meetingCalendarDays", () => {
  const opts = { locale: "en", timeZone: "Asia/Tokyo", archivedLabel: "Archived" };
  const row = (id: string, title: string, meetingDate: string, extra: { startsAt?: string; archivedAt?: string } = {}) => ({
    id,
    title,
    meetingDate,
    startsAt: extra.startsAt ? new Date(extra.startsAt) : null,
    archivedAt: extra.archivedAt ? new Date(extra.archivedAt) : null,
  });

  it("groups meetings by day, in date order, keeping the input order within a day", () => {
    const days = meetingCalendarDays([row("a", "A", "2026-12-17"), row("b", "B", "2026-12-16"), row("c", "C", "2026-12-17")], opts);
    expect(days.map((day) => [day.date, day.entries?.map((entry) => entry.id)])).toEqual([
      ["2026-12-16", ["b"]],
      ["2026-12-17", ["a", "c"]],
    ]);
  });

  it("labels a timed meeting in the viewer's time zone and leaves all-day ones without a time", () => {
    const [day] = meetingCalendarDays(
      [row("t", "Timed", "2026-12-16", { startsAt: "2026-12-16T01:30:00Z" }), row("d", "All day", "2026-12-16")],
      opts,
    );
    const [timed, allDay] = day?.entries ?? [];
    expect(timed?.timeLabel).toContain("10:30");
    expect(allDay?.timeLabel).toBeUndefined();
    expect(timed?.kind).toBe("meeting");
  });

  it("mutes an archived meeting and says so in its label", () => {
    const [day] = meetingCalendarDays(
      [row("x", "Old sync", "2026-12-01", { archivedAt: "2026-12-02T00:00:00Z" }), row("y", "Live sync", "2026-12-01")],
      opts,
    );
    const [archived, live] = day?.entries ?? [];
    expect(archived).toMatchObject({ label: "Old sync (Archived)", muted: true });
    expect(live).toMatchObject({ label: "Live sync" });
    expect(live?.muted).toBeUndefined();
  });

  it("returns nothing for no meetings", () => {
    expect(meetingCalendarDays([], opts)).toEqual([]);
  });
});

describe("hrefs", () => {
  it("builds the list link with only the filters that are set", () => {
    expect(meetingsListHref("demo")).toBe("/w/demo/meetings");
    expect(meetingsListHref("demo", { q: " sprint ", kind: "retro", project: "ENG", archived: true })).toBe(
      "/w/demo/meetings?q=sprint&kind=retro&project=ENG&archived=1",
    );
    expect(meetingsListHref("demo", { q: "  ", archived: false })).toBe("/w/demo/meetings");
  });

  it("builds the calendar link, leaving out the default month view", () => {
    expect(meetingsCalendarHref("demo")).toBe("/w/demo/meetings/calendar");
    expect(meetingsCalendarHref("demo", { month: "2027-01", view: "month" })).toBe("/w/demo/meetings/calendar?month=2027-01");
    expect(
      meetingsCalendarHref("demo", {
        month: new Date(Date.UTC(2027, 0, 1)),
        view: "agenda",
        kind: "review",
        project: "ENG",
        archived: true,
      }),
    ).toBe("/w/demo/meetings/calendar?month=2027-01&view=agenda&kind=review&project=ENG&archived=1");
  });
});
