// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MonthCalendar, type MonthCalendarEntry } from "@/components/ui/month-calendar";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const entry = (overrides: Partial<MonthCalendarEntry> = {}): MonthCalendarEntry => ({
  id: "e1",
  label: "Design review",
  projectKey: "ENG",
  number: 4,
  category: "doing",
  ...overrides,
});

const days = [
  { date: "2026-01-05", entries: [entry(), entry({ id: "e2", label: "Overflow one" }), entry({ id: "e3", label: "Overflow two" })] },
  {
    date: "2026-01-07",
    entries: [entry({ id: "e4", label: "Span", startDate: "2026-01-07", endDate: "2026-01-09", overdue: true, timeLabel: "09:30" })],
  },
];

const ui = (props: Partial<React.ComponentProps<typeof MonthCalendar>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <MonthCalendar month={new Date(Date.UTC(2026, 0, 1))} today="2026-01-05" days={days} {...props} />
    </NextIntlClientProvider>,
  );

describe("MonthCalendar", () => {
  it("renders the month header, weekdays and day chips", () => {
    ui();
    expect(screen.getByText("January 2026")).toBeTruthy();
    expect(screen.getByText(en.common.weekdays.mon)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Design review/ })[0]).toBeTruthy();
    expect(screen.getByRole("button", { name: /Span/ })).toBeTruthy();
  });

  it("moves months internally or through onMonthChange", () => {
    const onMonthChange = vi.fn();
    const { rerender } = ui({ onMonthChange });
    fireEvent.click(screen.getByRole("button", { name: en.common.nextMonth }));
    expect(onMonthChange).toHaveBeenCalledWith(new Date(Date.UTC(2026, 1, 1)));
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <MonthCalendar month={new Date(Date.UTC(2026, 0, 1))} today="2026-01-05" days={days} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: en.common.nextMonth }));
    expect(screen.getByText("February 2026")).toBeTruthy();
  });

  it("selects days and entries", () => {
    const onSelectDay = vi.fn();
    const onSelectEntry = vi.fn();
    ui({ onSelectDay, onSelectEntry });
    const day = screen.getByRole("button", { name: /January 5, 2026/ });
    fireEvent.click(day);
    expect(onSelectDay).toHaveBeenCalledWith("2026-01-05");
    fireEvent.click(screen.getAllByRole("button", { name: /Design review/ })[0]);
    expect(onSelectEntry).toHaveBeenCalledWith("e1");
  });

  it("opens the overflow popover for extra entries", () => {
    const onSelectEntry = vi.fn();
    ui({ onSelectEntry });
    fireEvent.click(screen.getByRole("button", { name: "1 more" }));
    const popover = document.querySelector('[data-slot="calendar-day-overflow-popover"]') as HTMLElement;
    fireEvent.click(within(popover).getByRole("button", { name: /Overflow two/ }));
    expect(onSelectEntry).toHaveBeenCalledWith("e3");
  });

  it("navigates day focus with arrow keys", () => {
    ui();
    const day = screen.getByRole("button", { name: /January 5, 2026/ });
    fireEvent.keyDown(day, { key: "ArrowRight" });
    expect(document.activeElement?.getAttribute("aria-label")).toContain("January 6, 2026");
  });

  it("hides the toolbar and disables controls", () => {
    ui({ hideToolbar: true, disabled: true });
    expect(screen.queryByRole("button", { name: en.common.nextMonth })).toBeNull();
    expect((screen.getAllByRole("button", { name: /Design review/ })[0] as HTMLButtonElement).disabled).toBe(true);
  });
});
