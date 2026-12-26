// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OtpInput } from "@/components/ui/otp-input";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function renderOtp(props: React.ComponentProps<typeof OtpInput> = {}) {
  const utils = render(
    <NextIntlClientProvider locale="en" messages={en}>
      <OtpInput {...props} />
    </NextIntlClientProvider>,
  );
  const boxes = screen.getAllByRole("textbox") as HTMLInputElement[];
  return { ...utils, boxes };
}

const typed = (boxes: HTMLInputElement[], index: number, value: string) =>
  fireEvent.change(boxes[index] as HTMLInputElement, { target: { value } });

describe("OtpInput", () => {
  it("assembles a typed code left to right, advances focus, and completes at full length", () => {
    const onComplete = vi.fn();
    const { boxes } = renderOtp({ onComplete });
    expect(boxes).toHaveLength(6);
    typed(boxes, 0, "1");
    typed(boxes, 1, "2");
    typed(boxes, 2, "3");
    expect(document.activeElement).toBe(boxes[3]);
    typed(boxes, 3, "4");
    typed(boxes, 4, "5");
    typed(boxes, 5, "6x");
    expect(boxes.map((b) => b.value).join("")).toBe("123456");
    expect(onComplete).toHaveBeenCalledExactlyOnceWith("123456");
  });

  it("filters non-digits and replaces the digit in a filled box with the newly typed one", () => {
    const { boxes } = renderOtp({ defaultValue: "123456" });
    typed(boxes, 1, "92");
    expect(boxes.map((b) => b.value).join("")).toBe("193456");
    cleanup();
    const empty = renderOtp({});
    typed(empty.boxes, 0, "x");
    expect(empty.boxes.map((b) => b.value).join("")).toBe("");
  });

  it("removes a digit when a filled box is emptied, and Backspace walks back", () => {
    const { boxes } = renderOtp({ defaultValue: "123" });
    typed(boxes, 1, "");
    expect(boxes.map((b) => b.value).join("")).toBe("13");
    fireEvent.keyDown(boxes[2] as HTMLInputElement, { key: "Backspace" });
    expect(boxes.map((b) => b.value).join("")).toBe("1");
    expect(document.activeElement).toBe(boxes[1]);
    fireEvent.keyDown(boxes[0] as HTMLInputElement, { key: "Backspace" });
    expect(boxes.map((b) => b.value).join("")).toBe("");
    // Nothing left to delete: Backspace on the empty first box is a no-op.
    fireEvent.keyDown(boxes[0] as HTMLInputElement, { key: "Backspace" });
    expect(boxes.map((b) => b.value).join("")).toBe("");
  });

  it("moves focus with arrows, Home and End, and Delete removes in place", () => {
    const { boxes } = renderOtp({ defaultValue: "1234" });
    fireEvent.keyDown(boxes[1] as HTMLInputElement, { key: "ArrowRight" });
    expect(document.activeElement).toBe(boxes[2]);
    fireEvent.keyDown(boxes[2] as HTMLInputElement, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(boxes[1]);
    fireEvent.keyDown(boxes[1] as HTMLInputElement, { key: "End" });
    expect(document.activeElement).toBe(boxes[4]);
    fireEvent.keyDown(boxes[4] as HTMLInputElement, { key: "Home" });
    expect(document.activeElement).toBe(boxes[0]);
    fireEvent.keyDown(boxes[1] as HTMLInputElement, { key: "Delete" });
    expect(boxes.map((b) => b.value).join("")).toBe("134");
  });

  it("pasting a full code replaces everything; a partial paste inserts at the box", () => {
    const onComplete = vi.fn();
    const { boxes } = renderOtp({ defaultValue: "99", onComplete });
    fireEvent.paste(boxes[0] as HTMLInputElement, { clipboardData: { getData: () => "12-34 56" } });
    expect(boxes.map((b) => b.value).join("")).toBe("123456");
    expect(onComplete).toHaveBeenCalledExactlyOnceWith("123456");

    cleanup();
    const second = renderOtp({ defaultValue: "1" });
    fireEvent.paste(second.boxes[1] as HTMLInputElement, { clipboardData: { getData: () => "23x" } });
    expect(second.boxes.map((b) => b.value).join("")).toBe("123");
    fireEvent.paste(second.boxes[0] as HTMLInputElement, { clipboardData: { getData: () => "abc" } });
    expect(second.boxes.map((b) => b.value).join("")).toBe("123");
  });

  it("keeps the code contiguous when focus jumps past the end", () => {
    const { boxes } = renderOtp({ defaultValue: "12" });
    fireEvent.focus(boxes[5] as HTMLInputElement);
    expect(document.activeElement).toBe(boxes[2]);
  });

  it("supports controlled value, hidden form name, disabled and invalid states", () => {
    const onValueChange = vi.fn();
    const { container, boxes } = renderOtp({ value: "42", onValueChange, name: "code", invalid: true });
    expect(boxes[0]?.value).toBe("4");
    typed(boxes, 2, "7");
    expect(onValueChange).toHaveBeenCalledWith("427");
    expect(boxes[0]?.getAttribute("aria-invalid")).toBe("true");
    expect(container.querySelector('input[name="code"]')).toBeTruthy();

    cleanup();
    const second = renderOtp({ disabled: true });
    expect(second.boxes.every((b) => b.disabled)).toBe(true);
  });

  it("focuses the first empty box on mount when autoFocus is set", () => {
    const { boxes } = renderOtp({ defaultValue: "12", autoFocus: true });
    expect(document.activeElement).toBe(boxes[2]);
  });
});
