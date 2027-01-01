// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TemplatePicker } from "@/components/wiki/template-picker";
import en from "@/messages/en.json";

afterEach(() => cleanup());

describe("TemplatePicker blank page option", () => {
  it("renders Blank page as the last full-size card, not as a button in the search row", () => {
    const templates = [{ id: "t1", title: "Meeting notes", description: "Notes", icon: "meeting" as const }];
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <TemplatePicker templates={templates} selectedId="blank" onSelect={vi.fn()} />
      </NextIntlClientProvider>,
    );
    const blank = screen.getByRole("button", { name: en.wiki.blankPage });
    expect(blank.getAttribute("aria-pressed")).toBe("true");
    expect(blank.className).toContain("rounded-lg");
    expect(blank.className).toContain("border");
    expect(blank.className).toContain("p-3");
    const cards = [...container.querySelectorAll('[data-slot="template-picker"] .grid > button')];
    expect(cards.at(-1)).toBe(blank);
  });
});
