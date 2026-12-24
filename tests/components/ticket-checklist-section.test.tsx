// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TicketChecklistSection } from "@/components/tickets/ticket-checklist-section";
import en from "@/messages/en.json";

vi.mock("@/app/actions/tickets", () => ({
  addChecklistItemAction: vi.fn(),
  moveChecklistItemAction: vi.fn(),
  removeChecklistItemAction: vi.fn(),
  renameChecklistItemAction: vi.fn(),
  setChecklistItemDoneAction: vi.fn(),
}));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => () => undefined }));

afterEach(cleanup);

const withIntl = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

const section = (focusAdd: boolean) => <TicketChecklistSection workspaceId="w1" ticketKey="ENG-1" items={[]} canEdit focusAdd={focusAdd} />;

describe("TicketChecklistSection", () => {
  it("stays mounted while empty and folded, so a half-typed item is not lost", () => {
    const { rerender } = render(withIntl(section(false)));
    const field = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "write docs" } });
    // The section folds and unfolds around it: the same field, the same text.
    rerender(withIntl(section(true)));
    rerender(withIntl(section(false)));
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("write docs");
  });

  it("puts the caret in the add field when the empty section is opened", () => {
    const { rerender } = render(withIntl(section(false)));
    expect(document.activeElement).not.toBe(screen.getByRole("textbox"));
    rerender(withIntl(section(true)));
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });
});
