// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MoveTicketDialog } from "@/components/tickets/move-ticket-dialog";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ options: vi.fn(), move: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }));

vi.mock("@/app/actions/tickets", () => ({
  createTicketOptionsAction: (input: unknown) => mocks.options(input),
  moveTicketAction: (input: unknown) => mocks.move(input),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.options.mockResolvedValue({
    ok: true,
    data: {
      projects: [
        { key: "ENG", name: "Engineering" },
        { key: "OPS", name: "Operations" },
      ],
    },
  });
  mocks.move.mockResolvedValue({ ok: true, data: { projectKey: "OPS", number: 12 } });
});
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof MoveTicketDialog>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common, errors: en.errors }}>
      <MoveTicketDialog
        open
        onOpenChange={vi.fn()}
        workspaceId="w1"
        ticketKey="ENG-1"
        currentProjectKey="ENG"
        onMoved={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );

const selectTarget = () => fireEvent.click(screen.getByRole("combobox"));

describe("MoveTicketDialog", () => {
  it("loads projects excluding the current one and keeps Move disabled until a target is chosen", async () => {
    ui();
    await waitFor(() => expect(mocks.options).toHaveBeenCalledWith({ workspaceId: "w1", projectKey: "ENG" }));
    expect((screen.getByRole("button", { name: en.tickets.moveTicket }) as HTMLButtonElement).disabled).toBe(true);
    selectTarget();
    expect(await screen.findByRole("option", { name: "OPS-Operations" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /ENG-Engineering/ })).toBeNull();
  });

  it("moves the ticket and reports the new key", async () => {
    const onOpenChange = vi.fn();
    const onMoved = vi.fn();
    ui({ onOpenChange, onMoved });
    await waitFor(() => expect(mocks.options).toHaveBeenCalledTimes(1));
    selectTarget();
    fireEvent.click(await screen.findByRole("option", { name: "OPS-Operations" }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.moveTicket }));
    await waitFor(() => expect(mocks.move).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", targetProjectKey: "OPS" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.movedToProject.replace("{key}", "OPS-12"));
    expect(onMoved).toHaveBeenCalledWith("OPS-12");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows the server message when the move fails", async () => {
    mocks.move.mockResolvedValueOnce({ ok: false, error: { message: "Blocked" } });
    ui();
    await waitFor(() => expect(mocks.options).toHaveBeenCalledTimes(1));
    selectTarget();
    fireEvent.click(await screen.findByRole("option", { name: "OPS-Operations" }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.moveTicket }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Blocked"));
  });

  it("shows a load error with retry and recovers", async () => {
    mocks.options.mockResolvedValueOnce({ ok: false, error: { message: "Offline" } });
    ui();
    expect(await screen.findByText("Offline")).toBeTruthy();
    expect((screen.getByRole("button", { name: en.tickets.moveTicket }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: en.common.retry }));
    await waitFor(() => expect(mocks.options).toHaveBeenCalledTimes(2));
  });

  it("shows an unexpected error when loading throws", async () => {
    mocks.options.mockRejectedValueOnce(new Error("network"));
    ui();
    expect(await screen.findByText(en.errors.unexpected)).toBeTruthy();
  });
});
