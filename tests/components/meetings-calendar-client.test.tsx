// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MonthCalendarDay } from "@/components/ui/month-calendar";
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

function renderCalendar(extra: Partial<React.ComponentProps<typeof MeetingsCalendarClient>> = {}) {
  return render(
    <NextIntlClientProvider
      locale="en"
      messages={{ meetings: en.meetings, common: en.common, sharedUi: en.sharedUi, calendarView: en.calendarView }}
    >
      <MeetingsCalendarClient
        ws="demo"
        today="2026-12-20"
        month="2026-12"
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

  it("switches to the agenda without losing the period or the filters", () => {
    renderCalendar({ search: "sprint" });
    fireEvent.click(screen.getByRole("button", { name: "Agenda" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2026-12&view=agenda&q=sprint");
  });

  it("drops the month grid in the agenda view", () => {
    renderCalendar({ view: "agenda" });
    expect(document.querySelector('[data-slot="month-calendar"]')).toBeNull();
    expect(document.querySelector('[data-slot="agenda-calendar"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Agenda" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("applies the filters through the URL", () => {
    renderCalendar({ month: "2027-02" });
    fireEvent.click(screen.getByRole("button", { name: "Retro" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2027-02&kind=retro");
    fireEvent.change(screen.getByRole("combobox", { name: "Filter by project" }), { target: { value: "ENG" } });
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2027-02&project=ENG");
    fireEvent.click(screen.getByRole("button", { name: "Show archived" }));
    expect(push).toHaveBeenLastCalledWith("/w/demo/meetings/calendar?month=2027-02&archived=1");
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
});
