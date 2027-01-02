// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnchorCommentDialog } from "@/components/wiki/anchor-comment-dialog";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ add: vi.fn(), refresh: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/actions/wiki-comments", () => ({ addPageCommentAction: (input: unknown) => mocks.add(input) }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }));

const anchor = { from: 3, to: 8, quote: "selected text", top: 0, left: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.add.mockResolvedValue({ ok: true, data: {} });
});
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof AnchorCommentDialog>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ wikiPage: en.wikiPage, tickets: en.tickets, errors: en.errors, common: en.common }}>
      <AnchorCommentDialog
        workspaceId="w1"
        spaceKey="DOCS"
        pageId="p1"
        anchor={anchor}
        setAnchor={vi.fn()}
        open
        setOpen={vi.fn()}
        draft="Check this"
        setDraft={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );

describe("AnchorCommentDialog", () => {
  it("shows the quote and the draft", () => {
    ui();
    expect(screen.getByText(/selected text/)).toBeTruthy();
    expect((screen.getByLabelText(en.wikiPage.commentOnSelectedText) as HTMLTextAreaElement).value).toBe("Check this");
  });

  it("disables submit for a blank draft", () => {
    ui({ draft: "   " });
    expect((screen.getByRole("button", { name: en.tickets.comment }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("posts the trimmed comment with its anchor and clears state", async () => {
    const setAnchor = vi.fn();
    const setOpen = vi.fn();
    const setDraft = vi.fn();
    ui({ setAnchor, setOpen, setDraft });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.comment }));
    await waitFor(() =>
      expect(mocks.add).toHaveBeenCalledWith({
        workspaceId: "w1",
        spaceKey: "DOCS",
        pageId: "p1",
        bodyText: "Check this",
        anchor: { from: 3, to: 8, quote: "selected text" },
      }),
    );
    expect(setOpen).toHaveBeenCalledWith(false);
    expect(setAnchor).toHaveBeenCalledWith(null);
    expect(setDraft).toHaveBeenCalledWith("");
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.commentAdded);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("reports the server error without closing", async () => {
    mocks.add.mockResolvedValueOnce({ ok: false, error: { message: "Blocked" } });
    const setOpen = vi.fn();
    ui({ setOpen });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.comment }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Blocked"));
    expect(setOpen).not.toHaveBeenCalled();
  });

  it("cancels from the button", () => {
    const setOpen = vi.fn();
    ui({ setOpen });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.cancel }));
    expect(setOpen).toHaveBeenCalledWith(false);
  });
});
