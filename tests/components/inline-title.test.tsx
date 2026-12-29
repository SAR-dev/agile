// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InlineTitle } from "@/components/tickets/inline-title";
import en from "@/messages/en.json";

afterEach(cleanup);

function edit(onSave: (value: string) => unknown) {
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets }}>
      <InlineTitle value="Old title" onSave={onSave} heading />
    </NextIntlClientProvider>,
  );
  fireEvent.doubleClick(screen.getByRole("button"));
  return screen.getByRole("textbox", { name: en.tickets.ticketTitle });
}

describe("InlineTitle", () => {
  it("saves on Enter, as one line", () => {
    const onSave = vi.fn();
    const field = edit(onSave);
    fireEvent.change(field, { target: { value: "New\ntitle" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSave).toHaveBeenCalledWith("New title");
  });

  it("saves on blur", () => {
    const onSave = vi.fn();
    const field = edit(onSave);
    fireEvent.change(field, { target: { value: "Blurred" } });
    fireEvent.blur(field);
    expect(onSave).toHaveBeenCalledWith("Blurred");
  });

  it("cancels on Escape", () => {
    const onSave = vi.fn();
    fireEvent.keyDown(edit(onSave), { key: "Escape" });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("leaves Enter to the input method while composing", () => {
    const onSave = vi.fn();
    const field = edit(onSave);
    fireEvent.change(field, { target: { value: "Draft" } });
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    expect(onSave).not.toHaveBeenCalled();
  });
});
