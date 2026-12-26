// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { GanttShowcase } from "@/app/showcase/gantt-demos";
import en from "@/messages/en.json";

afterEach(() => cleanup());

beforeAll(() => {
  // jsdom has no pointer capture; the demo only needs the calls to exist.
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});

function renderGantt() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <GanttShowcase />
    </NextIntlClientProvider>,
  );
}

const bar = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-gantt-bar="${id}"]`) as HTMLElement;
const arrow = (container: HTMLElement, id: string) => container.querySelector<SVGGElement>(`[data-gantt-arrow="${id}"]`);

describe("Gantt showcase", () => {
  it("renders header labels per zoom level, including the quarter label", () => {
    const { container } = renderGantt();
    const cells = () => [...container.querySelectorAll("[data-gantt-header-cell]")].map((cell) => cell.textContent);
    expect(cells()).toContain("Jan 5");
    fireEvent.click(screen.getByRole("button", { name: "Month" }));
    expect(cells()).toEqual(expect.arrayContaining(["Jan", "Feb", "Mar"]));
    fireEvent.click(screen.getByRole("button", { name: "Quarter" }));
    // The 4-day Q2 stub is too narrow to label; the full first quarter is labelled.
    expect(cells().filter(Boolean)).toEqual(["Q1 2026"]);
    expect(screen.getByRole("button", { name: "Quarter" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("applies a move with no successors immediately, without a dialog", () => {
    const { container } = renderGantt();
    const before = bar(container, "b2").getAttribute("aria-valuenow");
    fireEvent.keyDown(bar(container, "b2"), { key: "ArrowRight" });
    expect(bar(container, "b2").getAttribute("aria-valuenow")).toBe(String(Number(before) + 1));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("previews shifted successors in a dialog, then applies or discards them", async () => {
    const { container } = renderGantt();
    const successorFrom = bar(container, "a2").getAttribute("aria-valuenow");
    // ENG-102 ends on day 20; moving it right pushes ENG-103 (and then ENG-104).
    fireEvent.keyDown(bar(container, "a1"), { key: "ArrowRight", shiftKey: true });
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText(/ENG-103 Payment retry flow/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(bar(container, "a2").getAttribute("aria-valuenow")).toBe(successorFrom);
    expect(bar(container, "a1").getAttribute("aria-valuetext")).toBe("Jan 7, 2026 – Jan 25, 2026");

    fireEvent.keyDown(bar(container, "a1"), { key: "ArrowRight", shiftKey: true });
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reschedule" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(bar(container, "a1").getAttribute("aria-valuetext")).toBe("Jan 7, 2026 – Jan 26, 2026");
    expect(Number(bar(container, "a2").getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(19);
  });

  it("draws arrows at the row's index including group headers, and drops them when a group collapses", () => {
    const { container } = renderGantt();
    // Rows: r1(0), group(1), e1(2), a1(3), a2(4) → centres 126 → 162.
    expect(arrow(container, "a1-a2")?.querySelector("path")?.getAttribute("d")).toMatch(/^M \d+ 126 .* V 162 /);
    expect(arrow(container, "a1-a2")?.getAttribute("data-violated")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: /Mobile app/, expanded: true }));
    expect(container.querySelector('[data-gantt-bar="b1"]')).toBeNull();
    expect(arrow(container, "b1-b2")).toBeNull();
  });

  it("marks a link violated when the successor is moved ahead of its predecessor", () => {
    const { container } = renderGantt();
    for (let step = 0; step < 4; step += 1) fireEvent.keyDown(bar(container, "a3"), { key: "ArrowLeft" });
    // ENG-104 now starts before ENG-103 ends; nothing pushes the moved row back.
    expect(arrow(container, "a2-a3")?.getAttribute("data-violated")).toBe("true");
  });

  it("shows the loading skeleton as a status and the empty state on demand", () => {
    renderGantt();
    fireEvent.click(screen.getByRole("button", { name: "Loading" }));
    expect(screen.getByRole("status").textContent).toContain("Loading the timeline");
    fireEvent.click(screen.getByRole("button", { name: "Empty" }));
    expect(screen.getByText(/No dated tickets yet/)).toBeTruthy();
  });

  it("flags a start date after the due date using the shared date picker", () => {
    renderGantt();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Start date: 2026-01-12/ }));
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2026-02-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Feb 10, 2026");
    expect(alert.textContent).toContain("Jan 30, 2026");
    expect(screen.getByRole("button", { name: /Start date: 2026-02-10/ }).getAttribute("aria-invalid")).toBe("true");
  });
});
