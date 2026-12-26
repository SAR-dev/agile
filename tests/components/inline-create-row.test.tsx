// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InlineCreateRow, type InlineCreateRowProps, toSingleLine } from "@/components/board/inline-create-row";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function renderRow(props: InlineCreateRowProps = {}) {
  render(
    <NextIntlClientProvider locale="en" messages={{ board: en.board }}>
      <InlineCreateRow projectKey="ENG" {...props} />
    </NextIntlClientProvider>,
  );
  return screen.getByRole("textbox", { name: en.board.newTicketTitle }) as HTMLTextAreaElement;
}

const type = (field: HTMLTextAreaElement, value: string) => fireEvent.change(field, { target: { value } });
const pressEnter = (field: HTMLTextAreaElement, init: KeyboardEventInit = {}) => fireEvent.keyDown(field, { key: "Enter", ...init });

describe("toSingleLine", () => {
  it("turns line breaks and the space around them into one space", () => {
    expect(toSingleLine("a\nb")).toBe("a b");
    expect(toSingleLine("a  \r\n\r\n  b")).toBe("a b");
    expect(toSingleLine("no break")).toBe("no break");
  });
});

describe("InlineCreateRow", () => {
  it("is visible straight away with one row and a disabled Create button", () => {
    const field = renderRow();
    expect(field.rows).toBe(1);
    expect(screen.getByRole("button", { name: /create/i })).toHaveProperty("disabled", true);
    expect(screen.queryByRole("button", { name: /cancel/i })).toBeNull();
  });

  it("creates on Enter with the trimmed title and clears the field", async () => {
    const onCreate = vi.fn(() => true);
    const field = renderRow({ onCreate });
    type(field, "  Fix login redirect  ");
    await act(async () => {
      pressEnter(field);
    });
    expect(onCreate).toHaveBeenCalledWith("Fix login redirect");
    expect(field.value).toBe("");
  });

  it("never inserts a newline: Enter, with or without Shift, is handled", async () => {
    const onCreate = vi.fn(() => true);
    const field = renderRow({ onCreate });
    type(field, "One");
    await act(async () => {
      expect(pressEnter(field)).toBe(false);
    });
    type(field, "Two");
    await act(async () => {
      expect(pressEnter(field, { shiftKey: true })).toBe(false);
    });
    expect(onCreate).toHaveBeenNthCalledWith(1, "One");
    expect(onCreate).toHaveBeenNthCalledWith(2, "Two");
  });

  it("turns pasted line breaks into spaces", () => {
    const field = renderRow();
    type(field, "first line\nsecond line");
    expect(field.value).toBe("first line second line");
  });

  it("creates when a soft keyboard reports Enter only as a line-break input", async () => {
    const onCreate = vi.fn(() => true);
    const field = renderRow({ onCreate });
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(field, "From phone\n");
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertLineBreak" }));
    });
    expect(onCreate).toHaveBeenCalledWith("From phone");
  });

  it("does not create on an empty or blank title", async () => {
    const onCreate = vi.fn();
    const field = renderRow({ onCreate });
    await act(async () => {
      pressEnter(field);
    });
    type(field, "   ");
    await act(async () => {
      pressEnter(field);
    });
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("ignores the Enter that confirms an IME conversion", async () => {
    const onCreate = vi.fn();
    const field = renderRow({ onCreate });
    type(field, "日本語");
    await act(async () => {
      pressEnter(field, { isComposing: true });
      pressEnter(field, { keyCode: 229 });
    });
    expect(onCreate).not.toHaveBeenCalled();
    expect(field.value).toBe("日本語");
  });

  it("is disabled while saving, then cleared and focused again on success", async () => {
    let finish: (created: boolean) => void = () => {};
    const onCreate = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
    const field = renderRow({ onCreate });
    type(field, "Slow one");
    await act(async () => {
      pressEnter(field);
    });
    expect(field.disabled).toBe(true);
    expect(field.value).toBe("Slow one");
    await act(async () => finish(true));
    expect(field.disabled).toBe(false);
    expect(field.value).toBe("");
    expect(document.activeElement).toBe(field);
  });

  it("keeps the typed title when creating fails", async () => {
    const field = renderRow({ onCreate: async () => false });
    type(field, "Will fail");
    await act(async () => {
      pressEnter(field);
    });
    expect(field.value).toBe("Will fail");
    expect(field.disabled).toBe(false);
  });

  it("clears and blurs on Escape", () => {
    const field = renderRow();
    field.focus();
    type(field, "Never mind");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field.value).toBe("");
    expect(document.activeElement).not.toBe(field);
  });

  it("hands the typed title to the full dialog and clears the field", () => {
    const onMoreOptions = vi.fn();
    const field = renderRow({ onMoreOptions });
    type(field, "  Needs details ");
    fireEvent.click(screen.getByRole("button", { name: en.board.moreOptions }));
    expect(onMoreOptions).toHaveBeenCalledWith("Needs details");
    expect(field.value).toBe("");
  });

  it("only offers More options when something handles it", () => {
    renderRow();
    expect(screen.queryByRole("button", { name: en.board.moreOptions })).toBeNull();
  });

  it("grows with its content, hides the scrollbar, and scrolls past the maximum height", () => {
    const scrollHeight = vi.spyOn(HTMLTextAreaElement.prototype, "scrollHeight", "get");
    scrollHeight.mockReturnValue(54);
    const field = renderRow();
    type(field, "short");
    expect(field.style.height).toBe("54px");
    expect(field.style.overflowY).toBe("hidden");

    scrollHeight.mockReturnValue(400);
    type(field, "a very long title that wraps over and over");
    expect(field.style.height).toBe("144px");
    expect(field.style.overflowY).toBe("auto");
    scrollHeight.mockRestore();
  });
});
