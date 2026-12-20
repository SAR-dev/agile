import { describe, expect, it } from "vitest";
import {
  meetingCalendarDays,
  meetingsCalendarHref,
  meetingsCalendarWindow,
  meetingsListHref,
  meetingWeekDays,
  parseMeetingsCalendarParams,
  weekAgendaDays,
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
      { month: "2027-02", view: "week", date: "2027-02-10", q: "  sprint ", kind: "retro", project: "ENG", archived: "1" },
      TODAY,
    );
    expect(state.month.toISOString()).toBe("2027-02-01T00:00:00.000Z");
    expect(state).toMatchObject({
      view: "week",
      date: "2027-02-10",
      query: "sprint",
      kind: "retro",
      project: "ENG",
      includeArchived: true,
    });
  });

  it("falls back to the defaults for invalid values", () => {
    const state = parseMeetingsCalendarParams(
      { month: "2026-13", view: "year", date: "2026-02-31", kind: "party", archived: "yes", project: "" },
      TODAY,
    );
    expect(state.month.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(state).toMatchObject({ view: "month", date: TODAY, kind: undefined, project: undefined, includeArchived: false });
  });

  it("shows the month for an old agenda link", () => {
    expect(parseMeetingsCalendarParams({ month: "2027-02", view: "agenda" }, TODAY)).toMatchObject({ view: "month" });
  });

  it("anchors the month on the week's date when only a date is given", () => {
    const state = parseMeetingsCalendarParams({ view: "week", date: "2027-03-05" }, TODAY);
    expect(state.month.toISOString()).toBe("2027-03-01T00:00:00.000Z");
    expect(state.date).toBe("2027-03-05");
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
  it("loads the week plus a day either side for the week view", () => {
    // Wed 2026-12-16 -> Mon 12-14 .. Sun 12-20, padded to Sun 12-13 .. Mon 12-21.
    expect(meetingsCalendarWindow(month, "week", "2026-12-16")).toEqual({ from: "2026-12-13", to: "2026-12-21" });
    // Sunday belongs to the week that started on the Monday before it.
    expect(meetingsCalendarWindow(month, "week", "2026-12-20")).toEqual({ from: "2026-12-13", to: "2026-12-21" });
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
        kind: "review",
        project: "ENG",
        archived: true,
      }),
    ).toBe("/w/demo/meetings/calendar?month=2027-01&kind=review&project=ENG&archived=1");
  });

  it("anchors the week view by date and leaves the month out (and the date out of the month view)", () => {
    expect(meetingsCalendarHref("demo", { month: "2027-01", date: "2027-01-13", view: "week", q: "x" })).toBe(
      "/w/demo/meetings/calendar?view=week&date=2027-01-13&q=x",
    );
    expect(meetingsCalendarHref("demo", { month: "2027-01", date: "2027-01-13", view: "month" })).toBe(
      "/w/demo/meetings/calendar?month=2027-01",
    );
  });
});

describe("meetingWeekDays", () => {
  const opts = { locale: "en", timeZone: "Asia/Tokyo", archivedLabel: "Archived" };
  const row = (
    id: string,
    meetingDate: string,
    startsAt: string | null,
    extra: { durationMinutes?: number | null; archivedAt?: string; title?: string } = {},
  ) => ({
    id,
    title: extra.title ?? id,
    meetingDate,
    startsAt: startsAt ? new Date(startsAt) : null,
    durationMinutes: extra.durationMinutes === undefined ? 30 : extra.durationMinutes,
    archivedAt: extra.archivedAt ? new Date(extra.archivedAt) : null,
  });
  // Week of Mon 2026-12-14 .. Sun 2026-12-20.
  const week = (rows: ReturnType<typeof row>[], o = opts) => meetingWeekDays(rows, "2026-12-16", o);

  it("returns the seven days of the anchor's week, Monday first", () => {
    expect(week([]).map((day) => day.date)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
  });

  it("places a timed meeting by its start and duration in the viewer's zone", () => {
    // 01:30Z is 10:30 in Tokyo.
    const wed = week([row("a", "2026-12-16", "2026-12-16T01:30:00Z", { durationMinutes: 90 })])[2];
    expect(wed?.timed).toHaveLength(1);
    expect(wed?.timed[0]).toMatchObject({ id: "a", startMinute: 630, endMinute: 720 });
    expect(wed?.timed[0]?.timeLabel).toContain("10:30");
    expect(wed?.timed[0]?.timeLabel).toContain("12:00");
    expect(wed?.timed[0]?.startLabel).toContain("10:30");
  });

  it("draws a meeting without a saved duration as an hour", () => {
    const [block] = week([row("a", "2026-12-16", "2026-12-16T01:00:00Z", { durationMinutes: null })])[2]?.timed ?? [];
    expect(block).toMatchObject({ startMinute: 600, endMinute: 660 });
  });

  it("puts the meeting on the viewer's day, not the creator's stored day", () => {
    // Stored on the 15th (creator in UTC-ish), but 16:30Z on the 15th is 01:30 on the 16th in Tokyo.
    const days = week([row("a", "2026-12-15", "2026-12-15T16:30:00Z")]);
    expect(days[1]?.timed).toHaveLength(0);
    expect(days[2]?.timed.map((block) => block.id)).toEqual(["a"]);
    expect(days[2]?.timed[0]?.startMinute).toBe(90);
  });

  it("picks up a meeting stored just outside the week that lands inside it for the viewer", () => {
    // Stored on Sun 12-13, but 15:30Z is 00:30 Mon 12-14 in Tokyo.
    const days = week([row("a", "2026-12-13", "2026-12-13T15:30:00Z")]);
    expect(days[0]?.timed[0]).toMatchObject({ id: "a", startMinute: 30 });
  });

  it("drops meetings outside the week", () => {
    const days = week([row("a", "2026-12-21", "2026-12-21T01:00:00Z"), row("b", "2026-12-13", null)]);
    expect(days.flatMap((day) => [...day.timed, ...day.allDay])).toHaveLength(0);
  });

  it("splits a meeting that runs past midnight into one block per day", () => {
    // 22:30 to 00:30 Tokyo time.
    const days = week([row("a", "2026-12-16", "2026-12-16T13:30:00Z", { durationMinutes: 120 })]);
    expect(days[2]?.timed[0]).toMatchObject({ startMinute: 1350, endMinute: 1440, continuesAfter: true });
    expect(days[3]?.timed[0]).toMatchObject({ startMinute: 0, endMinute: 30, continuesBefore: true });
    expect(days[2]?.timed[0]?.key).not.toBe(days[3]?.timed[0]?.key);
  });

  it("keeps a meeting that ends exactly at midnight on its own day", () => {
    // 23:00 to 00:00 Tokyo time.
    const days = week([row("a", "2026-12-16", "2026-12-16T14:00:00Z", { durationMinutes: 60 })]);
    expect(days[2]?.timed[0]).toMatchObject({ startMinute: 1380, endMinute: 1440 });
    expect(days[2]?.timed[0]?.continuesAfter).toBeUndefined();
    expect(days[3]?.timed).toHaveLength(0);
  });

  it("lists all-day meetings in the strip by their stored day", () => {
    const days = week([row("a", "2026-12-17", null, { title: "Offsite" })]);
    expect(days[3]?.allDay).toEqual([{ id: "a", label: "Offsite", kind: "meeting", muted: undefined }]);
    expect(days[3]?.timed).toHaveLength(0);
  });

  it("mutes an archived meeting and says so in its label", () => {
    const days = week([row("a", "2026-12-16", "2026-12-16T01:00:00Z", { archivedAt: "2026-12-10T00:00:00Z", title: "Old" })]);
    expect(days[2]?.timed[0]).toMatchObject({ label: "Old (Archived)", muted: true });
  });

  it("orders a day's blocks by start", () => {
    const days = week([row("late", "2026-12-16", "2026-12-16T05:00:00Z"), row("early", "2026-12-16", "2026-12-16T00:00:00Z")]);
    expect(days[2]?.timed.map((block) => block.id)).toEqual(["early", "late"]);
  });

  it("reads the wall clock of the zone, so a daylight-saving day still lines up", () => {
    // New York springs forward on 2026-03-08: 12:00 local is 16:00Z that day, 17:00Z on the day before.
    const days = meetingWeekDays([row("a", "2026-03-08", "2026-03-08T16:00:00Z", { durationMinutes: 60 })], "2026-03-08", {
      ...opts,
      timeZone: "America/New_York",
    });
    expect(days[6]?.timed[0]).toMatchObject({ startMinute: 720, endMinute: 780 });
  });
});

describe("weekAgendaDays", () => {
  it("lists all-day meetings first, then timed ones with their start", () => {
    const week = meetingWeekDays(
      [
        {
          id: "t",
          title: "Timed",
          meetingDate: "2026-12-16",
          startsAt: new Date("2026-12-16T01:00:00Z"),
          durationMinutes: 30,
          archivedAt: null,
        },
        { id: "d", title: "All day", meetingDate: "2026-12-16", startsAt: null, durationMinutes: null, archivedAt: null },
      ],
      "2026-12-16",
      { locale: "en", timeZone: "Asia/Tokyo", archivedLabel: "Archived" },
    );
    const wed = weekAgendaDays(week)[2];
    expect(wed?.entries?.map((entry) => entry.id)).toEqual(["d", "t"]);
    expect(wed?.entries?.[1]?.timeLabel).toContain("10:00");
    expect(wed?.entries?.[0]?.timeLabel).toBeUndefined();
  });
});
