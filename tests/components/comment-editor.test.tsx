// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentEditor } from "@/components/tickets/comment-editor";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function ui(props: Partial<React.ComponentProps<typeof CommentEditor>> = {}) {
  return (
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets }}>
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

  it("shows the grouped formatting row only when asked", async () => {
    const { rerender } = render(ui({ showToolbar: false }));
    await screen.findByLabelText("Comment editor");
    expect(screen.queryByRole("toolbar", { name: en.tickets.formatting })).toBeNull();

    rerender(ui({ showToolbar: true }));
    const toolbar = screen.getByRole("toolbar", { name: en.tickets.formatting });
    expect(toolbar).toBeTruthy();
    // Three groups (inline, blocks, link) separated by rules: 9 toggle buttons.
    expect(toolbar.querySelectorAll("button")).toHaveLength(9);
  });

  it("puts the formatting row above the writing surface and keeps it on one line", async () => {
    render(ui({ showToolbar: true }));
    const surface = await screen.findByLabelText("Comment editor");
    const toolbar = screen.getByRole("toolbar", { name: en.tickets.formatting });
    expect(toolbar.compareDocumentPosition(surface) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toolbar.className).toContain("flex-nowrap");
    expect(toolbar.className).toContain("overflow-x-auto");
  });

  it("opens the link form above the writing surface too", async () => {
    render(ui({ showToolbar: true }));
    const surface = await screen.findByLabelText("Comment editor");
    fireEvent.click(screen.getByRole("button", { name: en.tickets.addLink }));
    const link = screen.getByLabelText(en.tickets.linkUrl);
    expect(link.compareDocumentPosition(surface) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("toggles a mark and reflects it as pressed", async () => {
    render(ui({ showToolbar: true }));
    await screen.findByLabelText("Comment editor");
    const bold = screen.getByRole("button", { name: en.tickets.formatBold });
    expect(bold.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(bold);
    expect(bold.getAttribute("aria-pressed")).toBe("true");
  });

  it("opens and cancels the link form", async () => {
    render(ui({ showToolbar: true }));
    await screen.findByLabelText("Comment editor");
    fireEvent.click(screen.getByRole("button", { name: en.tickets.addLink }));
    expect(screen.getByLabelText(en.tickets.linkUrl)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.cancel }));
    expect(screen.queryByLabelText(en.tickets.linkUrl)).toBeNull();
  });

  it("reports Escape outside the link form", async () => {
    const onEscape = vi.fn();
    render(ui({ onEscape }));
    const editor = await screen.findByLabelText("Comment editor");
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });
});
