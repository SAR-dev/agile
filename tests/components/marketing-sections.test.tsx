// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BaselinesChipGraphic,
  BoardGraphic,
  BurndownGraphic,
  CalendarChipGraphic,
  ConfigureChipGraphic,
  FieldsChipGraphic,
  FiltersChipGraphic,
  NotificationsChipGraphic,
  SearchGraphic,
  SprintGraphic,
  TicketsChipGraphic,
  TriageGraphic,
  WorklogsChipGraphic,
} from "@/components/marketing/feature-graphics";
import { Ai, Brand, DayPlan, Guardrails, Meetings, Migrate, Security, Uploads, Wiki } from "@/components/marketing/highlights";
import { Keyboard } from "@/components/marketing/keyboard";
import en from "@/messages/en.json";

vi.mock("motion/react", () => ({
  useInView: () => true,
  useReducedMotion: () => true,
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
  },
}));

afterEach(() => cleanup());

const wrap = (children: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ landing: en.landing, enums: en.enums }}>
      {children}
    </NextIntlClientProvider>,
  );

const SECTIONS = [
  [Wiki, "wiki", en.landing.wiki.title],
  [Meetings, "meetings", en.landing.meetings.title],
  [DayPlan, "day-plan", en.landing["day-plan"].title],
  [Guardrails, "guardrails", en.landing.guardrails.title],
  [Ai, "ai", en.landing.ai.title],
  [Security, "security", en.landing.security.title],
  [Brand, "brand", en.landing.brand.title],
  [Migrate, "migrate", en.landing.migrate.title],
  [Uploads, "uploads", en.landing.uploads.title],
] as const;

describe("marketing highlight sections", () => {
  it.each(SECTIONS)("%s renders its section with title and points", (Component, id, title) => {
    const { container } = wrap(<Component />);
    const section = container.querySelector(`section[id="${id}"]`);
    expect(section).not.toBeNull();
    expect(section?.querySelector("h2")?.textContent).toBe(title);
    expect(section?.querySelectorAll("li").length).toBeGreaterThan(0);
  });

  it("Uploads lists the three file guarantees", () => {
    wrap(<Uploads />);
    for (const key of ["scan", "image", "video"] as const) {
      expect(screen.getByText(en.landing.uploads.items[key].title)).toBeTruthy();
    }
  });
});

describe("Keyboard section", () => {
  it("lists every shortcut and shows the chosen sketch on tap", () => {
    wrap(<Keyboard />);
    expect(screen.getByRole("heading", { name: new RegExp(en.landing.keyboard.title) })).toBeTruthy();
    for (const shortcut of Object.values(en.landing.keyboard.shortcuts)) {
      expect(screen.getByText(shortcut).closest("button")).toBeTruthy();
    }
    fireEvent.click(screen.getByText(en.landing.keyboard.shortcuts.goToBoard).closest("button") as HTMLElement);
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(en.landing.keyboard.shortcuts.goToBoard);
  });

  it("reacts to the G-chord keys while in view", () => {
    wrap(<Keyboard />);
    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "b" });
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(en.landing.keyboard.shortcuts.goToBoard);
    fireEvent.keyDown(window, { key: "c" });
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe(en.landing.keyboard.shortcuts.createTicket);
  });
});

describe("feature graphics", () => {
  it.each([
    ["BoardGraphic", BoardGraphic],
    ["SprintGraphic", SprintGraphic],
    ["BurndownGraphic", BurndownGraphic],
    ["TriageGraphic", TriageGraphic],
    ["SearchGraphic", SearchGraphic],
    ["TicketsChipGraphic", TicketsChipGraphic],
    ["NotificationsChipGraphic", NotificationsChipGraphic],
    ["ConfigureChipGraphic", ConfigureChipGraphic],
    ["FiltersChipGraphic", FiltersChipGraphic],
    ["CalendarChipGraphic", CalendarChipGraphic],
    ["FieldsChipGraphic", FieldsChipGraphic],
    ["WorklogsChipGraphic", WorklogsChipGraphic],
    ["BaselinesChipGraphic", BaselinesChipGraphic],
  ] as const)("%s renders without crashing", (_name, Graphic) => {
    const { container } = wrap(<Graphic />);
    expect(container.firstChild).not.toBeNull();
  });
});
