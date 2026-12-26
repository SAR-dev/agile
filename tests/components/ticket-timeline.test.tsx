// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TicketTimeline } from "@/components/projects/timeline/ticket-timeline";
import { buildTicketTimeline, type TimelineTicketInput } from "@/components/projects/timeline/timeline-model";
import en from "@/messages/en.json";

// The real sheet loads the ticket through a server action; the timeline only needs to open it.
vi.mock("@/app/actions/todos", () => ({ addSourceTodoAction: vi.fn() }));
vi.mock("@/components/tickets/ticket-sheet", () => ({
  TicketSheet: ({ ticketKey, open }: { ticketKey: string | null; open: boolean }) =>
    open ? <div data-testid="ticket-sheet">{ticketKey}</div> : null,
}));

afterEach(() => cleanup());

const TODAY = "2026-03-10";
const ticket = (overrides: Partial<TimelineTicketInput> & { id: string }): TimelineTicketInput => ({
  key: `ENG-${overrides.id}`,
  title: `Ticket ${overrides.id}`,
  category: "todo",
  statusName: "To do",
  startDate: null,
  dueDate: null,
  ...overrides,
});

function renderTimeline(tickets: TimelineTicketInput[], props: Partial<React.ComponentProps<typeof TicketTimeline>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TicketTimeline ws="demo" workspaceId="ws-1" timeline={buildTicketTimeline(tickets, TODAY)} {...props} />
    </NextIntlClientProvider>,
  );
}

const bar = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-timeline-bar="${id}"]`) as HTMLElement;

// Anchor is 2026-03-03 (earliest start 03-10 = today, minus 7), so 03-12 is day 9 and 03-14 is day 11.
const MIXED = [
  ticket({ id: "1", startDate: "2026-03-12", dueDate: "2026-03-14" }),
  ticket({ id: "2", startDate: "2026-03-10", dueDate: "2026-03-10", category: "doing", statusName: "In progress" }),
];

describe("TicketTimeline", () => {
  it("places bars by day offset and draws an inclusive span at the default month zoom", () => {
    const { container } = renderTimeline(MIXED);
    // Month zoom is 6px per day.
    expect(bar(container, "1").style.left).toBe(`${9 * 6}px`);
    expect(bar(container, "1").style.width).toBe(`${3 * 6}px`);
    // A one-day ticket is exactly one day wide.
    expect(bar(container, "2").style.left).toBe(`${7 * 6}px`);
    expect(bar(container, "2").style.width).toBe("6px");
  });

  it("puts the today marker on today's day", () => {
    const { container } = renderTimeline(MIXED);
    const today = container.querySelector<HTMLElement>("[data-timeline-today]") as HTMLElement;
    expect(today.style.left).toBe(`${7 * 6}px`);
    expect(within(today).getByText("Today")).toBeTruthy();
  });

  it("rescales bars and the header when the zoom changes", () => {
    const { container } = renderTimeline(MIXED);
    const labels = () => [...container.querySelectorAll("[data-timeline-header-cell]")].map((cell) => cell.textContent);
    expect(labels()).toEqual(expect.arrayContaining(["Mar", "Apr"]));

    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    expect(screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Month" }).getAttribute("aria-pressed")).toBe("false");
    // Week zoom is 16px per day.
    expect(bar(container, "1").style.left).toBe(`${9 * 16}px`);

    fireEvent.click(screen.getByRole("button", { name: "Quarter" }));
    // The 90-day minimum range reaches June, so a second quarter starts inside it.
    expect(labels().filter(Boolean)).toEqual(["Q1 2026", "Q2 2026"]);
  });

  it("starts at the zoom it is given", () => {
    const { container } = renderTimeline(MIXED, { initialZoom: "day" });
    expect(bar(container, "1").style.left).toBe(`${9 * 36}px`);
  });

  it("uses the danger tone only for overdue bars", () => {
    const { container } = renderTimeline([
      ticket({ id: "1", startDate: "2026-03-01", dueDate: "2026-03-05" }),
      ticket({ id: "2", startDate: "2026-03-01", dueDate: "2026-03-05", category: "done", statusName: "Done" }),
      ticket({ id: "3", startDate: "2026-03-01", dueDate: "2026-03-20" }),
    ]);
    expect(bar(container, "1").className).toContain("bg-danger-subtle");
    expect(bar(container, "2").className).toContain("bg-status-done-bar");
    expect(bar(container, "3").className).toContain("bg-status-todo-bar");
  });

  it("names every bar with its key, status and dates", () => {
    const { container } = renderTimeline(MIXED);
    expect(bar(container, "1").getAttribute("aria-label")).toBe("ENG-1 Ticket 1, To do, Mar 12, 2026 to Mar 14, 2026");
    expect(bar(container, "1").getAttribute("title")).toBe(bar(container, "1").getAttribute("aria-label"));
  });

  it("opens the ticket sheet from a bar or from the row title", () => {
    const { container } = renderTimeline(MIXED);
    expect(screen.queryByTestId("ticket-sheet")).toBeNull();
    fireEvent.click(bar(container, "1"));
    expect(screen.getByTestId("ticket-sheet").textContent).toBe("ENG-1");
    fireEvent.click(screen.getByRole("button", { name: "Ticket 2" }));
    expect(screen.getByTestId("ticket-sheet").textContent).toBe("ENG-2");
  });

  it("links the ticket key to the ticket page", () => {
    renderTimeline(MIXED);
    expect(screen.getByRole("link", { name: "ENG-1" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-1");
  });

  it("scrolls today into view from the Today button, keeping some of the past visible", () => {
    const scrollTo = vi.fn();
    HTMLElement.prototype.scrollTo = scrollTo as unknown as HTMLElement["scrollTo"];
    // Anchor 2025-12-25, so today (03-10) is day 75: 75 * 6px - 96px of lead.
    renderTimeline([ticket({ id: "1", startDate: "2026-01-01", dueDate: "2026-01-10" })]);
    scrollTo.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(scrollTo).toHaveBeenCalledWith({ left: 75 * 6 - 96, behavior: "smooth" });
  });

  it("shows the truncation notice only when truncated", () => {
    const { rerender } = renderTimeline(MIXED);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <TicketTimeline ws="demo" workspaceId="ws-1" timeline={buildTicketTimeline(MIXED, TODAY)} truncated />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("status").textContent).toContain("first 500");
  });

  it("shows an empty state with its action when there are no dated tickets", () => {
    renderTimeline([ticket({ id: "1" })], { emptyAction: <a href="/x">Clear filters</a> });
    expect(screen.getByText("No dated tickets.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear filters" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Month" })).toBeNull();
  });
});
