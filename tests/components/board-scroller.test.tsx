// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardScroller } from "@/components/board/board-scroller";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const rect = (left: number, right: number, top = 0, bottom = 500) => ({
  x: left,
  y: top,
  left,
  right,
  top,
  bottom,
  width: right - left,
  height: bottom - top,
  toJSON: () => ({}),
});

function ui(dragging = false) {
  render(
    <NextIntlClientProvider locale="en" messages={{ boardPage: en.boardPage }}>
      <BoardScroller dragging={dragging}>
        <div data-col>One</div>
        <div data-col>Two</div>
      </BoardScroller>
    </NextIntlClientProvider>,
  );
  const scroller = document.querySelector('[data-slot="board-scroller"]') as HTMLElement;
  const viewport = document.querySelector("[data-board-viewport]") as HTMLElement;
  scroller.getBoundingClientRect = () => rect(0, 1000) as DOMRect;
  Object.defineProperties(viewport, {
    clientWidth: { configurable: true, value: 400 },
    scrollWidth: { configurable: true, value: 1200 },
    scrollLeft: { configurable: true, writable: true, value: 0 },
  });
  const scrollBy = vi.fn();
  (viewport as HTMLElement & { scrollBy: typeof scrollBy }).scrollBy = scrollBy;
  const column = viewport.firstElementChild as HTMLElement;
  column.getBoundingClientRect = () => rect(0, 300) as DOMRect;
  return { scroller, viewport, scrollBy };
}

beforeEach(() => {
  vi.spyOn(window, "requestAnimationFrame").mockImplementation(
    (cb) => window.setTimeout(() => cb(performance.now()), 16) as unknown as number,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BoardScroller", () => {
  it("shows only the arrow with room to scroll", () => {
    const { viewport } = ui();
    // Measure runs after render; fire a scroll to re-measure with the stubbed sizes.
    fireEvent.scroll(viewport);
    expect(screen.getByRole("button", { name: en.boardPage.scrollRight })).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.boardPage.scrollLeft })).toBeNull();
  });

  it("shows the left arrow once scrolled right", () => {
    const { viewport } = ui();
    viewport.scrollLeft = 500;
    fireEvent.scroll(viewport);
    expect(screen.getByRole("button", { name: en.boardPage.scrollLeft })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.boardPage.scrollRight })).toBeTruthy();
  });

  it("jumps one column when an arrow is clicked", () => {
    const { viewport, scrollBy } = ui();
    fireEvent.scroll(viewport);
    fireEvent.click(screen.getByRole("button", { name: en.boardPage.scrollRight }));
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: 316 }));
  });

  it("highlights the edge arrow while the pointer rests there", () => {
    const { viewport } = ui();
    fireEvent.scroll(viewport);
    fireEvent.pointerMove(window, { clientX: 980, clientY: 100, pointerType: "mouse" });
    const right = screen.getByRole("button", { name: en.boardPage.scrollRight });
    expect(right.className).toContain("opacity-100");
    fireEvent.pointerUp(window);
    expect(screen.getByRole("button", { name: en.boardPage.scrollRight }).className).toContain("opacity-0");
  });

  it("ignores touch pointers", () => {
    const { viewport } = ui();
    fireEvent.scroll(viewport);
    const event = new MouseEvent("pointermove", { clientX: 980, clientY: 100, bubbles: true });
    Object.defineProperty(event, "pointerType", { value: "touch" });
    window.dispatchEvent(event);
    expect(screen.getByRole("button", { name: en.boardPage.scrollRight }).className).toContain("opacity-0");
  });
});
