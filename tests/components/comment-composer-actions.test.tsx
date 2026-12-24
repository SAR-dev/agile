// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentComposerActions } from "@/components/comments/comment-composer-actions";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function ui(props: Partial<React.ComponentProps<typeof CommentComposerActions>> = {}) {
  return (
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common }}>
      <CommentComposerActions
        mention={<button type="button">Mention</button>}
        onAttach={vi.fn()}
        toolbarOpen={false}
        onToggleToolbar={vi.fn()}
        sending={false}
        length={0}
        counterFrom={4500}
        counterMax={5000}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        submitLabel="Comment"
        canSubmit={false}
        {...props}
      />
    </NextIntlClientProvider>
  );
}

describe("CommentComposerActions", () => {
  it("always offers Cancel, even with nothing typed, and disables an empty submit", () => {
    const onCancel = vi.fn();
    render(ui({ onCancel, canSubmit: false }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: "Comment" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("submits when allowed", () => {
    const onSubmit = vi.fn();
    render(ui({ onSubmit, canSubmit: true }));
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("leaves out the paperclip when the composer cannot take files", () => {
    const { rerender } = render(ui({ onAttach: undefined }));
    expect(screen.queryByRole("button", { name: en.tickets.attachFile })).toBeNull();
    rerender(ui({ onAttach: vi.fn() }));
    expect(screen.getByRole("button", { name: en.tickets.attachFile })).toBeTruthy();
  });

  it("reflects the formatting toggle", () => {
    const onToggleToolbar = vi.fn();
    render(ui({ toolbarOpen: true, onToggleToolbar }));
    const toggle = screen.getByRole("button", { name: en.tickets.formatting });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toggle);
    expect(onToggleToolbar).toHaveBeenCalledTimes(1);
  });

  it("shows the counter only near the limit and marks it over the limit", () => {
    const { rerender } = render(ui({ length: 100 }));
    expect(screen.queryByText(/\/5000/)).toBeNull();
    rerender(ui({ length: 4600 }));
    expect(screen.getByText("4600/5000").className).not.toContain("text-destructive");
    rerender(ui({ length: 5001 }));
    expect(screen.getByText("5001/5000").className).toContain("text-destructive");
  });

  it("does not take focus from the editor when a button is pressed", () => {
    render(ui());
    const cancel = screen.getByRole("button", { name: en.tickets.cancel });
    // fireEvent returns false when the event was default-prevented.
    expect(fireEvent.mouseDown(cancel)).toBe(false);
  });

  it("locks the tools while sending", () => {
    render(ui({ sending: true, canSubmit: true }));
    for (const name of [en.tickets.attachFile, en.tickets.formatting, en.tickets.cancel]) {
      expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    // The spinner adds to the accessible name, so find the button by its label text.
    expect(screen.getByText("Comment").closest("button")?.getAttribute("aria-busy")).toBe("true");
  });
});
