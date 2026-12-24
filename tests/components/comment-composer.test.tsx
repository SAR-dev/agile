// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/comments", () => ({ createCommentAction: vi.fn() }));
vi.mock("@/app/actions/attachments", () => ({ linkCommentAttachmentsAction: vi.fn() }));
vi.mock("@/lib/attachments/upload-client", () => ({
  uploadTicketFile: vi.fn(),
  uploadFile: vi.fn(),
  namedCopy: vi.fn(),
  screenshotFileName: vi.fn(),
}));

import { CommentComposer } from "@/components/tickets/comment-composer";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function ui(props: Partial<React.ComponentProps<typeof CommentComposer>> = {}) {
  return (
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, uploads: en.uploads, common: en.common }}>
      <CommentComposer onSubmit={vi.fn()} {...props} />
    </NextIntlClientProvider>
  );
}

const cancelButton = () => screen.queryByRole("button", { name: en.tickets.cancel });
const field = async () => screen.findByLabelText(en.tickets.writeCommentAria);

describe("CommentComposer resting state", () => {
  it("is one quiet line with no action row until it is used", async () => {
    render(ui());
    await field();
    expect(cancelButton()).toBeNull();
    expect(screen.queryByRole("button", { name: en.tickets.attachFile })).toBeNull();
    expect(screen.queryByRole("button", { name: en.tickets.comment })).toBeNull();
  });

  it("shows the action row, with a visible Cancel, while focused", async () => {
    render(ui());
    const editor = await field();
    act(() => {
      fireEvent.focus(editor);
    });
    expect(cancelButton()).toBeTruthy();
    expect(screen.getByRole("button", { name: en.tickets.comment })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.tickets.attachFile })).toBeTruthy();
  });

  it("goes quiet again when focus leaves an empty composer", async () => {
    render(ui());
    const editor = await field();
    act(() => {
      fireEvent.focus(editor);
    });
    expect(cancelButton()).toBeTruthy();
    act(() => {
      fireEvent.blur(editor, { relatedTarget: document.body });
    });
    expect(cancelButton()).toBeNull();
  });

  it("stays open while focus moves between controls inside the composer", async () => {
    render(ui());
    const editor = await field();
    act(() => {
      fireEvent.focus(editor);
    });
    const attach = screen.getByRole("button", { name: en.tickets.attachFile });
    act(() => {
      fireEvent.blur(editor, { relatedTarget: attach });
      fireEvent.focus(attach);
    });
    expect(cancelButton()).toBeTruthy();
  });

  it("keeps the row open while the formatting row is on", async () => {
    render(ui());
    const editor = await field();
    act(() => {
      fireEvent.focus(editor);
    });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.formatting }));
    act(() => {
      fireEvent.blur(editor, { relatedTarget: document.body });
    });
    expect(screen.getByRole("toolbar", { name: en.tickets.formatting })).toBeTruthy();
    expect(cancelButton()).toBeTruthy();
  });

  it("Cancel closes the formatting row and returns to the quiet line", async () => {
    render(ui());
    const editor = await field();
    act(() => {
      fireEvent.focus(editor);
    });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.formatting }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.cancel }));
    expect(screen.queryByRole("toolbar", { name: en.tickets.formatting })).toBeNull();
    expect(cancelButton()).toBeNull();
  });

  it("replies keep their buttons without needing focus", async () => {
    render(ui({ compact: true, onCancel: vi.fn() }));
    await field();
    expect(cancelButton()).toBeTruthy();
  });

  it("carries the M hint only while resting, and never on replies", async () => {
    // The hint is CSS-gated on a `data-composer-shortcut` ancestor (set by useComposerShortcut).
    const hint = () => document.querySelector("[class*='data-composer-shortcut']");
    const { rerender } = render(ui());
    await field();
    expect(hint()).toBeTruthy();
    expect(hint()?.getAttribute("aria-hidden")).toBe("true");
    act(() => {
      fireEvent.focus(screen.getByLabelText(en.tickets.writeCommentAria));
    });
    expect(hint()).toBeNull();
    rerender(ui({ compact: true, onCancel: vi.fn() }));
    expect(hint()).toBeNull();
  });
});
