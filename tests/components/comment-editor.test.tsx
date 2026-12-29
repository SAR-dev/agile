// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentEditor } from "@/components/tickets/comment-editor";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function ui(props: Partial<React.ComponentProps<typeof CommentEditor>> = {}) {
  return (
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common }}>
      <CommentEditor
        placeholder="Write a comment…"
        ariaLabel="Comment editor"
        onDocChange={vi.fn()}
        onSubmitShortcut={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>
  );
}

describe("CommentEditor", () => {
  it("renders the writing surface with its accessible name", async () => {
    render(ui());
    expect(await screen.findByLabelText("Comment editor")).toBeTruthy();
  });

  it("does not render a fixed formatting toolbar", async () => {
    render(ui());
    await screen.findByLabelText("Comment editor");
    expect(screen.queryByRole("toolbar", { name: en.tickets.formatting })).toBeNull();
  });

  it("reports Escape outside the link form", async () => {
    const onEscape = vi.fn();
    render(ui({ onEscape }));
    const editor = await screen.findByLabelText("Comment editor");
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });
});
