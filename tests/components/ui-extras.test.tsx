// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BoardPreview } from "@/components/marketing/hero-board";
import { Features, GitWiki, Glance, Plan, Platform, SectionHeading, SelfHosting, SourceCode } from "@/components/marketing/sections";
import { Calendar } from "@/components/ui/calendar";
import en from "@/messages/en.json";

vi.mock("motion/react", () => ({
  useInView: () => true,
  useReducedMotion: () => true,
  motion: new Proxy(
    {},
    {
      get:
        (_target, tag: string) =>
        ({ children, ...props }: React.HTMLAttributes<HTMLElement>) =>
          React.createElement(tag, props, children),
    },
  ),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
});
afterEach(() => cleanup());

const wrap = (children: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {children}
    </NextIntlClientProvider>,
  );

describe("Calendar", () => {
  it("renders weekdays and shifts months", () => {
    const onSelect = vi.fn();
    wrap(<Calendar selected={new Date(2026, 0, 15)} onSelect={onSelect} />);
    expect(screen.getByText(en.common.weekdays.mon)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.common.previousMonth })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.common.nextMonth }));
    expect(screen.getByText("February 2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.common.previousMonth }));
    expect(screen.getByText("January 2026")).toBeTruthy();
  });

  it("selects a day and disables days before min", () => {
    const onSelect = vi.fn();
    wrap(<Calendar selected={new Date(2026, 0, 15)} onSelect={onSelect} min={new Date(2026, 0, 10)} />);
    const tenth = screen.getByRole("button", { name: /January 10, 2026/ });
    expect((tenth as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(tenth);
    expect(onSelect).toHaveBeenCalledTimes(1);
    const ninth = screen.getByRole("button", { name: /January 9, 2026/ });
    expect((ninth as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("marketing sections and hero", () => {
  it("renders SectionHeading", () => {
    wrap(
      <SectionHeading id="x" eyebrow="Eyebrow" title="Title">
        <p>Description</p>
      </SectionHeading>,
    );
    expect(screen.getByText("Eyebrow")).toBeTruthy();
    expect(screen.getByText("Title")).toBeTruthy();
  });

  it.each([
    ["Glance", Glance],
    ["Features", Features],
    ["Plan", Plan],
    ["Platform", Platform],
    ["SelfHosting", SelfHosting],
    ["GitWiki", GitWiki],
    ["SourceCode", SourceCode],
    ["BoardPreview", BoardPreview],
  ] as const)("%s renders without crashing", (_name, Component) => {
    wrap(<Component />);
    expect(document.body.textContent?.length ?? 0).toBeGreaterThan(0);
  });

  it("supports drag scrolling on the hero board", () => {
    wrap(<BoardPreview />);
    const scroller = screen.getByRole("region", { name: en.landing.preview.boardLabel });
    expect(scroller).not.toBeNull();
    const target = scroller as HTMLElement;
    Object.defineProperty(target, "scrollLeft", { configurable: true, writable: true, value: 100 });
    const pointer = (type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX });
      Object.defineProperties(event, { pointerType: { value: "mouse" }, pointerId: { value: 1 } });
      return event;
    };
    target.dispatchEvent(pointer("pointerdown", 200));
    target.dispatchEvent(pointer("pointermove", 150));
    expect(target.scrollLeft).toBe(150);
    fireEvent.pointerUp(target, { pointerId: 1 });
  });
});
