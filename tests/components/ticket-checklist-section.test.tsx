// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TicketChecklistSection } from "@/components/tickets/ticket-checklist-section";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  toggle: vi.fn(),
  add: vi.fn(),
  rename: vi.fn(),
  remove: vi.fn(),
  move: vi.fn(),
  refresh: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/tickets", () => ({
  setChecklistItemDoneAction: (input: unknown) => mocks.toggle(input),
  addChecklistItemAction: (input: unknown) => mocks.add(input),
  renameChecklistItemAction: (input: unknown) => mocks.rename(input),
  removeChecklistItemAction: (input: unknown) => mocks.remove(input),
  moveChecklistItemAction: (input: unknown) => mocks.move(input),
}));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => mocks.refresh }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const items = [
  { id: "i1", label: "First", done: false },
  { id: "i2", label: "Second", done: true },
];

const tc = en.sharedUi.checklist;

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of [mocks.toggle, mocks.add, mocks.rename, mocks.remove, mocks.move]) {
    fn.mockResolvedValue({ ok: true, data: items });
  }
});
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof TicketChecklistSection>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TicketChecklistSection workspaceId="w1" ticketKey="ENG-1" items={items} canEdit {...props} />
    </NextIntlClientProvider>,
  );

describe("TicketChecklistSection", () => {
  it("toggles an item and refreshes", async () => {
    ui();
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox", { name: "First" }));
    });
    await waitFor(() => expect(mocks.toggle).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", itemId: "i1", done: true }));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("adds an item and shows the success message", async () => {
    ui();
    fireEvent.change(screen.getByLabelText(tc.addPlaceholder), { target: { value: "Third" } });
    fireEvent.click(screen.getByRole("button", { name: tc.add }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", label: "Third" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.checklistItemAdded);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("renames an item on double-click", async () => {
    ui();
    fireEvent.doubleClick(screen.getByText("First"));
    const input = screen.getByLabelText(tc.edit);
    fireEvent.change(input, { target: { value: "First edited" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(mocks.rename).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", itemId: "i1", label: "First edited" }),
    );
  });

  it("removes an item", async () => {
    ui();
    fireEvent.click(screen.getAllByRole("button", { name: tc.remove })[0] as HTMLElement);
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", itemId: "i1" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.checklistItemRemoved);
  });

  it("moves an item up or down", async () => {
    ui();
    fireEvent.click(screen.getAllByRole("button", { name: tc.moveDown })[0] as HTMLElement);
    await waitFor(() => expect(mocks.move).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", itemId: "i1", direction: "down" }));
  });

  it("rolls back and toasts when a write fails", async () => {
    mocks.toggle.mockResolvedValueOnce({ ok: false, error: { message: "Locked" } });
    ui();
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox", { name: "First" }));
    });
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Locked"));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("disables editing for a read-only viewer", () => {
    ui({ canEdit: false });
    expect((screen.getByRole("checkbox", { name: "First" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByLabelText(tc.addPlaceholder)).toBeNull();
  });
});
