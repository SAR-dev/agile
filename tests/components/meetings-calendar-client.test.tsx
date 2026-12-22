// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MonthCalendarDay } from "@/components/ui/month-calendar";
import { meetingWeekDays, weekAgendaDays } from "@/lib/meetings/calendar-model";
import en from "@/messages/en.json";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));

import { MeetingsCalendarClient } from "@/components/meetings/meetings-calendar-client";

const days: MonthCalendarDay[] = [
  { date: "2026-12-16", entries: [{ id: "m1", label: "Sprint planning", kind: "meeting", timeLabel: "10:30 AM" }] },
  { date: "2026-12-17", entries: [{ id: "m2", label: "Old sync (Archived)", kind: "meeting", muted: true }] },
  // The grid spills into January; the agenda lists the shown month only.
  { date: "2027-01-04", entries: [{ id: "m3", label: "January kickoff", kind: "meeting" }] },
];

// Week of Mon 2026-12-14 .. Sun 2026-12-20 (viewer in UTC): an overlap pair on Wednesday, an all-day meeting on Thursday.
const weekRows = [
  {
    id: "w1",
    title: "Standup",
    meetingDate: "2026-12-16",
    startsAt: new Date("2026-12-16T09:30:00Z"),
    durationMinutes: 60,
    archivedAt: null,
  },
  {
    id: "w2",
    title: "Design review",
    meetingDate: "2026-12-16",
    startsAt: new Date("2026-12-16T10:00:00Z"),
    durationMinutes: 60,
    archivedAt: null,
  },
  { id: "w3", title: "Offsite", meetingDate: "2026-12-17", startsAt: null, durationMinutes: null, archivedAt: null },
];
const weekDays = meetingWeekDays(weekRows, "2026-12-16", { locale: "en", timeZone: "UTC", archivedLabel: "Archived" });

function renderCalendar(extra: Partial<React.ComponentProps<typeof MeetingsCalendarClient>> = {}) {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={{ meetings: en.meetings, common: en.common, sharedUi: en.sharedUi, calendarView: en.calendarView, filters: en.filters }}
    >
      <MeetingsCalendarClient
        ws="demo"
        today="2026-12-20"
        month="2026-12"
        date="2026-12-20"
        view="month"
        days={days}
        projects={[{ key: "ENG", name: "Engineering" }]}
        canCreate
        hasEditableSpace
        {...extra}
      />
    </NextIntlClientProvider>,
  );
}

const grid = () => within(document.querySelector<HTMLElement>('[data-slot="month-calendar"]') as HTMLElement);

beforeEach(() => push.mockReset());
afterEach(() => cleanup());

describe("MeetingsCalendarClient", () => {
  it("shows meetings on the month grid and opens one on click", () => {
    renderCalendar();
    fireEvent.click(grid().getByRole("button", { name: "Sprint planning" }));
    expect(push).toHaveBeenCalledWith("/w/demo/meetings/m1");
  });

  it("shows the month's meetings in the agenda that phones get, without the neighbouring month's", () => {
    renderCalendar();
    const agenda = within(document.querySelector<HTMLElement>('[data-slot="agenda-calendar"]') as HTMLElement);
    expect(agenda.getByText("Sprint planning")).toBeTruthy();
    expect(agenda.getByText("Old sync (Archived)")).toBeTruthy();
    expect(agenda.queryByText("January kickoff")).toBeNull();
  });

  it("dims archived chips", () => {
    renderCalendar();
    expect(grid().getByRole("button", { name: "Old sync (Archived)" }).className).toContain("opacity-60");
    expect(grid().getByRole("button", { name: "Sprint planning" }).className).not.toContain("opacity-60");
  });

  it("moves between months and back to today, keeping the filters", () => {
    renderCalendar({ kind: "retro", projectKey: "ENG", showArchived: true });
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2027-01&kind=retro&project=ENG&archived=1");
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2026-11&kind=retro&project=ENG&archived=1");
    cleanup();
    renderCalendar({ month: "2027-03" });
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2026-12");
  });

  it("offers Month and Week, and no agenda toggle", () => {
    renderCalendar();
    expect(screen.getByRole("button", { name: "Month" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByRole("button", { name: "Agenda" })).toBeNull();
  });

  it("switches to the week of today without losing the filters", () => {
    renderCalendar({ search: "sprint" });
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?view=week&date=2026-12-20&q=sprint");
  });

  it("switches to the first week of another month than today's", () => {
    renderCalendar({ month: "2027-02" });
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?view=week&date=2027-02-01");
  });

  it("switches back to the month of the shown week", () => {
    renderCalendar({ view: "week", date: "2027-01-13", weekDays, days: [] });
    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2027-01");
  });

  it("applies the filters through the sheet", () => {
    renderCalendar({ month: "2027-02" });
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Type" }), { target: { value: "retro" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by project" }), { target: { value: "ENG" } });
    fireEvent.click(screen.getByRole("button", { name: "Show archived" }));
    // Nothing applies until the sheet is applied.
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2027-02&kind=retro&project=ENG&archived=1");
  });

  it("says so when the month has no meetings", () => {
    renderCalendar({ days: [{ date: "2027-01-04", entries: [{ id: "m3", label: "January kickoff", kind: "meeting" }] }] });
    expect(screen.getByText("No meetings this month.")).toBeTruthy();
    expect(document.querySelector('[data-slot="agenda-calendar"]')).toBeNull();
  });

  it("offers New meeting only to people who can create one, with the project tag carried over", () => {
    renderCalendar({ projectKey: "ENG" });
    expect(screen.getByRole("link", { name: "New meeting" }).getAttribute("href")).toBe("/w/demo/meetings/new?project=ENG");
    cleanup();
    renderCalendar({ canCreate: false });
    expect(screen.queryByRole("link", { name: "New meeting" })).toBeNull();
  });

  describe("week view", () => {
    const renderWeek = (extra: Partial<React.ComponentProps<typeof MeetingsCalendarClient>> = {}) =>
      renderCalendar({ view: "week", date: "2026-12-16", weekDays, days: weekAgendaDays(weekDays), ...extra });
    const gridEl = () => within(document.querySelector<HTMLElement>('[data-slot="week-calendar"]') as HTMLElement);

    it("draws the week grid instead of the month grid, titled with the week's range", () => {
      renderWeek();
      expect(document.querySelector('[data-slot="month-calendar"]')).toBeNull();
      expect(document.querySelector('[data-slot="week-calendar"]')).not.toBeNull();
      expect(screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByText(/Dec 14\s*–\s*20,\s*2026/)).toBeTruthy();
    });

    it("shows seven day columns, Monday first, with all 24 hours on the axis", () => {
      renderWeek();
      const columns = [...document.querySelectorAll<HTMLElement>('[data-slot="week-day"]')];
      expect(columns.map((column) => column.dataset.date)).toEqual([
        "2026-12-14",
        "2026-12-15",
        "2026-12-16",
        "2026-12-17",
        "2026-12-18",
        "2026-12-19",
        "2026-12-20",
      ]);
      const gutter = document.querySelector<HTMLElement>('[data-slot="week-grid"]')?.firstElementChild as HTMLElement;
      expect(gutter.children).toHaveLength(24);
      expect(gutter.textContent).toContain("12 AM");
      expect(gutter.textContent).toContain("11 PM");
    });

    it("places a block by its start and duration (48px an hour) and opens it on click", () => {
      renderWeek();
      const block = gridEl().getByRole("button", { name: /^Standup, .*9:30.*10:30/ });
      expect(block.style.top).toBe("456px");
      expect(block.style.height).toBe("48px");
      fireEvent.click(block);
      expect(push).toHaveBeenCalledWith("/w/demo/meetings/w1");
    });

    it("puts overlapping meetings side by side", () => {
      renderWeek();
      const first = gridEl().getByRole("button", { name: /^Standup/ });
      const second = gridEl().getByRole("button", { name: /^Design review/ });
      expect(first.style.left).not.toBe(second.style.left);
      expect(first.style.width).toBe(second.style.width);
      expect(first.style.width).toContain("50%");
    });

    it("lists all-day meetings in a strip above the grid", () => {
      renderWeek();
      const strip = within(document.querySelector<HTMLElement>('[data-slot="week-all-day"]') as HTMLElement);
      expect(strip.getByText("All day")).toBeTruthy();
      fireEvent.click(strip.getByRole("button", { name: "Offsite" }));
      expect(push).toHaveBeenCalledWith("/w/demo/meetings/w3");
    });

    it("leaves the all-day strip out when no meeting is all-day", () => {
      renderWeek({
        weekDays: meetingWeekDays(weekRows.slice(0, 2), "2026-12-16", { locale: "en", timeZone: "UTC", archivedLabel: "Archived" }),
      });
      expect(document.querySelector('[data-slot="week-all-day"]')).toBeNull();
    });

    it("marks today's column header", () => {
      renderWeek();
      expect(document.querySelector('[data-today="true"]')?.textContent).toBe("20");
    });

    it("moves a week at a time and back to today, keeping the filters", () => {
      renderWeek({ kind: "retro", projectKey: "ENG", showArchived: true });
      fireEvent.click(screen.getByRole("button", { name: "Next week" }));
      expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?view=week&date=2026-12-23&kind=retro&project=ENG&archived=1");
      fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
      expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?view=week&date=2026-12-09&kind=retro&project=ENG&archived=1");
      fireEvent.click(screen.getByRole("button", { name: "Today" }));
      expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?view=week&date=2026-12-20&kind=retro&project=ENG&archived=1");
    });

    it("gives phones an agenda of the shown week, empty message included", () => {
      renderWeek();
      const agenda = within(document.querySelector<HTMLElement>('[data-slot="agenda-calendar"]') as HTMLElement);
      expect(agenda.getByText("Standup")).toBeTruthy();
      expect(agenda.getByText("Offsite")).toBeTruthy();
      cleanup();
      renderWeek({ days: [], weekDays: meetingWeekDays([], "2026-12-16", { locale: "en", timeZone: "UTC", archivedLabel: "Archived" }) });
      expect(screen.getByText("No meetings this week.")).toBeTruthy();
    });
  });
});
