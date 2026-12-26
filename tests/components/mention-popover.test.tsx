// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MentionPopover } from "@/components/tickets/mention-popover";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const members = [
  { id: "u1", name: "Ana Novak", email: "ana@example.test" },
  { id: "u2", name: "Ben Ortiz", email: "ben@example.test" },
  { id: "u3", name: "Ana Ruiz", email: "aruiz@example.test" },
];

function renderPopover(onSelect = vi.fn(), query = "") {
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common }}>
      <MentionPopover members={members} open onSelect={onSelect} query={query}>
        <button type="button">Mention</button>
      </MentionPopover>
    </NextIntlClientProvider>,
  );
  return onSelect;
}

describe("MentionPopover", () => {
  it("exposes the combobox pattern: expanded state, listbox controls, activedescendant", () => {
    renderPopover();
    const input = screen.getByRole("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    const listboxId = input.getAttribute("aria-controls");
    expect(listboxId).toBeTruthy();
    expect(document.getElementById(listboxId ?? "")?.getAttribute("role")).toBe("listbox");
    const activeId = input.getAttribute("aria-activedescendant");
    expect(activeId).toBeTruthy();
    expect(document.getElementById(activeId ?? "")?.textContent).toContain("Ana Novak");
    // Options are not tabbable; keyboard drives the active descendant.
    for (const option of screen.getAllByRole("option")) {
      expect(option.getAttribute("tabindex")).toBe("-1");
    }
  });

  it("moves the active descendant with arrow keys and selects with Enter", () => {
    const onSelect = renderPopover();
    const input = screen.getByRole("combobox");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(document.getElementById(input.getAttribute("aria-activedescendant") ?? "")?.textContent).toContain("Ben Ortiz");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "u2" }));
  });

  it("filters members by the query term", () => {
    renderPopover(vi.fn(), "ruiz");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("option").textContent).toContain("Ana Ruiz");
  });
});
